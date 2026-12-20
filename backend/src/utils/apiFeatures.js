const escapeRegex = (str) =>
  String(str).replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

class APIFeatures {
  constructor(query, queryStr) {
    this.query = query;
    this.queryStr = queryStr;
  }

  search() {
    if (this.queryStr.keyword && this.queryStr.keyword.trim() !== "") {
      const safeKeyword = escapeRegex(this.queryStr.keyword.trim());
      this.query = this.query.find({
        name: {
          $regex: safeKeyword,
          $options: "i",
        },
      });
    }
    return this;
  }

  filter() {
    const queryCopy = { ...this.queryStr };
    const removeFields = ["keyword", "page", "limit"];
    removeFields.forEach((key) => delete queryCopy[key]);

    // Strip Mongo operator keys to protect against query operator injection
    const sanitized = {};
    for (const [key, val] of Object.entries(queryCopy)) {
      if (!key.startsWith("$") && typeof val === "string") {
        sanitized[key] = val;
      }
    }

    this.query = this.query.find(sanitized);
    return this;
  }

  pagination(resultPerPage) {
    const currentPage = Math.max(1, Number(this.queryStr.page || 1));
    const skip = resultPerPage * (currentPage - 1);
    this.query = this.query.limit(resultPerPage).skip(skip);
    return this;
  }
}

export default APIFeatures;
