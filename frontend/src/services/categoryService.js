import axiosClient from "../api/axiosClient";

const UPLOAD_TIMEOUT_MS = 30000;

const categoryService = {
  getAllCategories: async (params = {}, signal) => {
    const response = await axiosClient.get("/categories", {
      params,
      signal,
    });
    return response.data;
  },
};

export default categoryService;
