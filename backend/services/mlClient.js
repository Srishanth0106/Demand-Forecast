import axios from "axios";

function getMlBaseUrl() {
  return process.env.ML_SERVICE_URL || "http://127.0.0.1:8001";
}

export async function checkMlHealth() {
  const res = await axios.get(`${getMlBaseUrl()}/health`, { timeout: 5000 });
  return res.data;
}

export async function requestMlPrediction(payload) {
  try {
    const res = await axios.post(`${getMlBaseUrl()}/predict`, payload, {
      timeout: 20000,
    });
    return res.data;
  } catch (err) {
    if (err.response) {
      const msg = err.response.data?.detail || `ML service error (${err.response.status})`;
      const error = new Error(msg);
      error.status = err.response.status;
      throw error;
    }
    const error = new Error("Python ML service is unreachable.");
    error.status = 503;
    throw error;
  }
}
