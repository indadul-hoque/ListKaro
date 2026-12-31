import { describe, it, expect, vi } from 'vitest';
import { signup } from '../src/modules/auth/auth.controller.js';
import { seedAdminUser } from '../src/scripts/seedAdmin.js';
import { User } from '../src/modules/auth/user.model.js';
import { PendingUser } from '../src/modules/auth/pendingUser.model.js';
import bcryptjs from 'bcryptjs';

vi.mock('../src/modules/auth/user.model.js');
vi.mock('../src/modules/auth/pendingUser.model.js');
vi.mock('bcryptjs');
vi.mock('../src/services/email/email.service.js', () => ({
  sendVarificationEmail: vi.fn(),
  sendWelcomeEmail: vi.fn()
}));

describe('User Controllers - signup', () => {
  it('should return error if missing fields', async () => {
    const req = { body: {} };
    const res = {
      status: vi.fn().mockReturnThis(),
      json: vi.fn()
    };

    await signup(req, res);

    expect(res.status).toHaveBeenCalledWith(400);
    expect(res.json).toHaveBeenCalledWith(expect.objectContaining({
      success: false,
      message: 'Please fill all the fields'
    }));
  });

  it('should return 409 if user already exists', async () => {
    const req = { 
      body: { name: 'John', email: 'john@example.com', phone: '1234567890', password: 'password123' } 
    };
    const res = {
      status: vi.fn().mockReturnThis(),
      json: vi.fn()
    };

    User.findOne.mockResolvedValueOnce({ email: 'john@example.com' }); // Mock existing user

    await signup(req, res);

    expect(res.status).toHaveBeenCalledWith(409);
    expect(res.json).toHaveBeenCalledWith({
      success: false,
      message: "User already exists with your entered email"
    });
  });

  it('should successfully create pending user', async () => {
    const req = { 
      body: { name: 'Jane', email: 'jane@example.com', phone: '0987654321', password: 'password123' } 
    };
    const res = {
      status: vi.fn().mockReturnThis(),
      json: vi.fn()
    };

    User.findOne.mockResolvedValueOnce(null); // No existing user
    PendingUser.deleteMany.mockResolvedValueOnce({});
    bcryptjs.hash.mockResolvedValueOnce('hashed_password');
    
    // We mock the save method on PendingUser instance prototype
    PendingUser.prototype.save = vi.fn().mockResolvedValueOnce({});

    await signup(req, res);

    expect(res.status).toHaveBeenCalledWith(201);
    expect(res.json).toHaveBeenCalledWith(expect.objectContaining({
      success: true,
      email: 'jane@example.com'
    }));
  });
});

describe('CLI seedAdminUser', () => {
  it('creates a new verified admin user when email does not exist', async () => {
    User.findOne.mockResolvedValueOnce(null);
    bcryptjs.hash.mockResolvedValueOnce('hashed_admin_pw');
    User.create.mockResolvedValueOnce({
      _id: 'admin-1',
      email: 'admin@listkaro.com',
      role: 'admin',
    });
    PendingUser.deleteMany.mockResolvedValueOnce({});

    const result = await seedAdminUser({
      name: 'ListKaro Admin',
      email: 'Admin@ListKaro.com',
      password: 'StrongPassword123',
      phone: '9876543210',
    });

    expect(User.create).toHaveBeenCalledWith(
      expect.objectContaining({
        name: 'ListKaro Admin',
        email: 'admin@listkaro.com',
        role: 'admin',
        isVarified: true,
      }),
    );
    expect(result).toEqual({
      action: 'created',
      userId: 'admin-1',
      email: 'admin@listkaro.com',
      role: 'admin',
    });
  });

  it('promotes an existing user to admin without requiring a password overwrite', async () => {
    const existing = {
      _id: 'user-99',
      email: 'owner@listkaro.com',
      role: 'user',
      isVarified: false,
      isDeleted: true,
      save: vi.fn().mockResolvedValueOnce(true),
    };
    User.findOne.mockResolvedValueOnce(existing);
    PendingUser.deleteMany.mockResolvedValueOnce({});

    const result = await seedAdminUser({ email: 'owner@listkaro.com' });

    expect(existing.role).toBe('admin');
    expect(existing.isVarified).toBe(true);
    expect(existing.isDeleted).toBe(false);
    expect(existing.save).toHaveBeenCalledTimes(1);
    expect(result.action).toBe('promoted');
  });

  it('rejects weak password when creating a new admin', async () => {
    User.findOne.mockResolvedValueOnce(null);

    await expect(
      seedAdminUser({
        name: 'Admin',
        email: 'admin@listkaro.com',
        password: '123',
      }),
    ).rejects.toThrow('at least 8 characters');
  });
});
