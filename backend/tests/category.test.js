import { describe, it, expect, vi, beforeEach } from "vitest";
import {
  addCategory,
  getAllCategories,
} from "../src/modules/category/category.contoller.js";
import Category from "../src/modules/category/category.model.js";

vi.mock("../src/modules/category/category.model.js", () => ({
  default: {
    findOne: vi.fn(),
    find: vi.fn(),
    create: vi.fn(),
  },
}));

vi.mock("../src/config/cloudinary.js", () => ({
  default: {
    uploader: {
      upload_stream: vi.fn(),
    },
  },
}));

const createMockRes = () => ({
  status: vi.fn().mockReturnThis(),
  json: vi.fn().mockReturnThis(),
  set: vi.fn().mockReturnThis(),
});

describe("Category Controller - addCategory", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("returns 400 when category name is missing or blank", async () => {
    const res = createMockRes();
    await addCategory({ body: { name: "   " } }, res, vi.fn());

    expect(res.status).toHaveBeenCalledWith(400);
    expect(res.json).toHaveBeenCalledWith({
      success: false,
      message: "Category name is required",
    });
  });

  it("returns 409 when category name or slug already exists", async () => {
    Category.findOne.mockReturnValueOnce({
      lean: vi.fn().mockResolvedValueOnce({ _id: "cat-1", name: "Snacks" }),
    });

    const res = createMockRes();
    await addCategory({ body: { name: "Snacks" } }, res, vi.fn());

    expect(res.status).toHaveBeenCalledWith(409);
    expect(res.json).toHaveBeenCalledWith({
      success: false,
      message: "Category with this name or slug already exists",
    });
    expect(Category.create).not.toHaveBeenCalled();
  });

  it("creates category with auto-generated slug, optional fields, and 201 status", async () => {
    Category.findOne.mockReturnValueOnce({
      lean: vi.fn().mockResolvedValueOnce(null),
    });
    const createdDoc = {
      _id: "cat-2",
      name: "Fresh Fruits",
      slug: "fresh-fruits",
      description: "Seasonal produce",
      isActive: true,
    };
    Category.create.mockResolvedValueOnce(createdDoc);

    const res = createMockRes();
    await addCategory(
      {
        body: {
          name: "  Fresh Fruits ",
          description: " Seasonal produce ",
          isActive: "true",
        },
      },
      res,
      vi.fn(),
    );

    expect(Category.create).toHaveBeenCalledWith({
      name: "Fresh Fruits",
      slug: "fresh-fruits",
      description: "Seasonal produce",
      isActive: true,
    });
    expect(res.set).toHaveBeenCalledWith("Location", "/api/v1/categories/cat-2");
    expect(res.status).toHaveBeenCalledWith(201);
    expect(res.json).toHaveBeenCalledWith({
      success: true,
      message: "Category added successfully",
      data: createdDoc,
    });
  });

  it("fetches active categories sorted by name", async () => {
    const mockCategories = [
      { _id: "c1", name: "Dairy", slug: "dairy", isActive: true },
      { _id: "c2", name: "Snacks", slug: "snacks", isActive: true },
    ];
    const leanMock = vi.fn().mockResolvedValueOnce(mockCategories);
    const sortMock = vi.fn().mockReturnValueOnce({ lean: leanMock });
    Category.find.mockReturnValueOnce({ sort: sortMock });

    const res = createMockRes();
    await getAllCategories({ query: {} }, res, vi.fn());

    expect(Category.find).toHaveBeenCalledWith({ isActive: true });
    expect(sortMock).toHaveBeenCalledWith({ name: 1 });
    expect(res.set).toHaveBeenCalledWith("Cache-Control", "public, max-age=60");
    expect(res.status).toHaveBeenCalledWith(200);
    expect(res.json).toHaveBeenCalledWith({
      success: true,
      message: "Categories fetched successfully",
      totalCategories: 2,
      data: mockCategories,
    });
  });
});
