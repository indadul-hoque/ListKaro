import mongoose from "mongoose";

const productSchema = new mongoose.Schema({
  name: {
    type: String,
    required: [true, "Please enter product name"],
    trim: true,
  },
  description: {
    type: String,
    required: [true, "Please enter product description"],
    trim: true,
  },
  price: {
    type: Number,
    required: [true, "Please enter product price"],
    min: [0, "Price cannot be less than 0"],
  },
  sellingUnit: {
    value: {
      type: Number,
      required: true,
      min: 0.01,
      default: 1,
    },
    unit: {
      type: String,
      enum: [
        "kg",
        "g",
        "gram",
        "litre",
        "ml",
        "pcs",
        "pack",
        "packet",
        "pouch",
        "bottle",
        "box",
        "jar",
        "can",
        "dozen",
      ],
      required: true,
      default: "pcs",
    },
  },
  ratings: {
    type: Number,
    default: 0,
    min: 0,
    max: 5,
  },
  image: [
    {
      public_id: {
        type: String,
        required: true,
      },
      url: {
        type: String,
        required: true,
      },
    },
  ],
  category: {
    type: mongoose.Schema.Types.ObjectId,
    ref: "Category",
    required: true,
  },
  stock: {
    value: {
      type: Number,
      required: true,
      default: 0,
      min: 0,
    },
    unit: {
      type: String,
      required: true,
      enum: [
        "kg",
        "g",
        "gram",
        "litre",
        "ml",
        "pcs",
        "pack",
        "packet",
        "pouch",
        "bottle",
        "box",
        "jar",
        "can",
        "dozen",
      ],
    },
  },
  noOfReviews: {
    type: Number,
    default: 0,
  },
  reviews: [
    {
      user: {
        type: mongoose.Schema.ObjectId,
        ref: "User",
        required: true,
      },
      name: {
        type: String,
        required: true,
      },
      rating: {
        type: Number,
        required: true,
        min: 1,
        max: 5,
      },
      comment: {
        type: String,
        required: true,
        maxlength: 500,
      },
    },
  ],
  isActive: {
    type: Boolean,
    required: true,
    default: true,
  },
  user: {
    type: mongoose.Schema.ObjectId,
    ref: "User",
    required: true,
  },
  createdAt: {
    type: Date,
    default: Date.now,
  },
});

productSchema.index({ category: 1, price: 1 });
productSchema.index({ ratings: -1, noOfReviews: -1 });
productSchema.index({ createdAt: -1 });
productSchema.index({ stock: 1 });

const Product = mongoose.model("Product", productSchema);
export default Product;
