import { useState, useEffect } from 'react'
import axios from 'axios'

const API_URL = (import.meta.env.VITE_API_URL || 'http://localhost:5000/api').replace(/\/$/, '')

const api = axios.create({ baseURL: API_URL })

api.interceptors.request.use((config) => {
  const token = localStorage.getItem('token')
  if (token) config.headers.Authorization = `Bearer ${token}`
  return config
})

export function useAuth() {
  const [user, setUser] = useState(null)
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    const token = localStorage.getItem('token')
    if (token) {
      api.get('/auth/me')
        .then(r => setUser(r.data))
        .catch(() => localStorage.removeItem('token'))
        .finally(() => setLoading(false))
    } else {
      setLoading(false)
    }
  }, [])

  const login = async (email, password) => {
    const r = await api.post('/auth/login', { email, password })
    localStorage.setItem('token', r.data.token)
    setUser(r.data)
    return r.data
  }

  const sendOtp = async (username, email, password, role) => {
    const r = await api.post('/auth/send-otp', { username, email, password, role })
    return r.data
  }

  const register = async (username, email, password, role, otp) => {
    const r = await api.post('/auth/register', { username, email, password, role, otp })
    localStorage.setItem('token', r.data.token)
    setUser(r.data)
    return r.data
  }

  const forgotPasswordOtp = async (email) => {
    const r = await api.post('/auth/forgot-password', { email })
    return r.data
  }

  const otpLogin = async (email, otp) => {
    const r = await api.post('/auth/otp-login', { email, otp })
    localStorage.setItem('token', r.data.token)
    setUser(r.data)
    return r.data
  }

  const resetPassword = async (newPassword) => {
    const r = await api.post('/auth/reset-password', { newPassword })
    setUser(u => (u ? { ...u, must_reset_password: false } : u))
    return r.data
  }

  const changePassword = async (currentPassword, newPassword) => {
    const r = await api.post('/auth/change-password', { currentPassword, newPassword })
    return r.data
  }

  const logout = () => {
    localStorage.removeItem('token')
    setUser(null)
  }

  const adminLogin = async (email, password) => {
    const r = await api.post('/auth/admin/login', { email, password })
    return r.data
  }

  const verifyAdminOtp = async (email, otp) => {
    const r = await api.post('/auth/admin/verify-otp', { email, otp })
    localStorage.setItem('token', r.data.token)
    setUser(r.data)
    return r.data
  }

  return { user, loading, login, adminLogin, verifyAdminOtp, sendOtp, register, forgotPasswordOtp, otpLogin, resetPassword, changePassword, logout }
}

export const booksApi = {
  getAll: (params) => api.get('/books', { params }).then(r => r.data),
  getMarketPolicy: () => api.get('/books/market-policy').then(r => r.data),
  getById: (id) => api.get(`/books/${id}`).then(r => r.data),
  create: (data) => api.post('/books', data).then(r => r.data),
  update: (id, data) => api.put(`/books/${id}`, data).then(r => r.data),
  delete: (id) => api.delete(`/books/${id}`).then(r => r.data),
  search: (q, filters = {}) => api.get('/books', { params: { search: q, ...filters } }).then(r => r.data),
  read: (id) => api.get(`/books/${id}/read`, { responseType: 'blob' }).then(r => r.data),
  download: (id) => api.get(`/books/${id}/download`, { responseType: 'blob' }).then(r => r.data),
  checkCopyright: (data) => api.post('/books/check-copyright', data).then(r => r.data),
  getReviews: (bookId) => api.get(`/books/${bookId}/reviews`).then(r => r.data),
  addReview: (bookId, rating, comment) => api.post(`/books/${bookId}/reviews`, { rating, comment }).then(r => r.data),
  reportCopyright: (bookId, reason, description) => api.post(`/books/${bookId}/report-copyright`, { reason, description }).then(r => r.data),
}

export const purchasesApi = {
  getLibrary: () => api.get('/purchases/library').then(r => r.data),
  purchase: (book_id) => api.post('/purchases', { book_id }).then(r => r.data),
  getRevenue: () => api.get('/purchases/revenue').then(r => r.data),
  initiatePayment: (book_id, provider) => api.post('/payments/initiate', { book_id, provider }).then(r => r.data),
  confirmPayment: (transaction_ref) => api.post('/payments/confirm', { transaction_ref }).then(r => r.data),
}

export const walletApi = {
  getWallet: () => api.get('/payments/wallet').then(r => r.data),
  initiateDeposit: (amount, provider, identifier) =>
    api.post('/payments/deposit/initiate', { amount, provider, identifier }).then(r => r.data),
  verifyDeposit: (tx_ref, test_approve = true) =>
    api.post('/payments/deposit/verify', { tx_ref, test_approve }).then(r => r.data),
  purchaseWithTokens: (book_id) =>
    api.post('/payments/purchase-with-tokens', { book_id }).then(r => r.data),
}

export const adminApi = {
  getStats: () => api.get('/admin/stats').then(r => r.data),
  getUsers: () => api.get('/admin/users').then(r => r.data),
  deleteUser: (id) => api.delete(`/admin/users/${id}`).then(r => r.data),
  getBooks: () => api.get('/admin/books').then(r => r.data),
  deleteBook: (id) => api.delete(`/admin/books/${id}`).then(r => r.data),
  updateUserRole: (id, role) => api.put(`/admin/users/${id}/role`, { role }).then(r => r.data),
  getPayments: () => api.get('/admin/payments').then(r => r.data),
  getCopyrightQueue: (status) => api.get('/admin/copyright-queue', { params: status ? { status } : {} }).then(r => r.data),
  getPendingBooks: (status) => api.get('/admin/pending-books', { params: status ? { status } : {} }).then(r => r.data),
  updateCopyrightStatus: (id, copyright_status, eipa_status, admin_notes) =>
    api.put(`/admin/books/${id}/copyright`, { copyright_status, eipa_status, admin_notes }).then(r => r.data),
  // Treasury & org bank accounts
  getTreasury: () => api.get('/admin/treasury').then(r => r.data),
  updateTreasury: (data) => api.put('/admin/treasury', data).then(r => r.data),
  // Author withdrawals
  getWithdrawals: () => api.get('/admin/withdrawals').then(r => r.data),
  processWithdrawal: (id, data) => api.put(`/admin/withdrawals/${id}`, data).then(r => r.data),
  // Centralized sectioned audit logs
  getAuditLogs: (params = {}) => api.get('/admin/audit-logs', { params }).then(r => r.data),
  exportAuditLogs: (params = {}) => api.get('/admin/audit-logs/export', { params, responseType: 'blob' }).then(r => r.data),
  // Reader copyright reports
  getCopyrightReports: () => api.get('/admin/copyright-reports').then(r => r.data),
  resolveCopyrightReport: (id, action, admin_notes) =>
    api.put(`/admin/copyright-reports/${id}`, { action, admin_notes }).then(r => r.data),
}

export const notificationsApi = {
  getAll: () => api.get('/notifications').then(r => r.data),
  markRead: (id) => api.put(`/notifications/${id}/read`).then(r => r.data),
  markAllRead: () => api.put('/notifications/read-all').then(r => r.data),
  broadcast: (title, message, type) => api.post('/notifications/broadcast', { title, message, type }).then(r => r.data),
}

export const recommendationsApi = {
  get: () => api.get('/recommendations').then(r => r.data),
}

export const authorApi = {
  getPublicProfile: (id) => api.get(`/author/public/${id}`).then(r => r.data),
  getProfile: () => api.get('/author/profile').then(r => r.data),
  updateProfile: (data) => api.put('/author/profile', data).then(r => r.data),
  updateProfileInfo: (data) => api.put('/author/profile-info', data).then(r => r.data),
  getBooks: () => api.get('/author/books').then(r => r.data),
  getPaymentSettings: () => api.get('/author/payment-settings').then(r => r.data),
  savePaymentSettings: (data) => api.put('/author/payment-settings', data).then(r => r.data),
  getTransactions: () => api.get('/author/transactions').then(r => r.data),
  getWithdrawals: () => api.get('/author/withdrawals').then(r => r.data),
  requestWithdrawal: (data) => api.post('/author/withdrawals', data).then(r => r.data),
  getReviews: () => api.get('/author/reviews').then(r => r.data),
  replyToReview: (reviewId, reply) => api.post(`/author/reviews/${reviewId}/reply`, { reply }).then(r => r.data),
}

export const faydaApi = {
  getStatus: () => api.get('/fayda/status').then(r => r.data),
  initiate: (return_to) => api.post('/fayda/initiate', { return_to }).then(r => r.data),
}

export const uploadApi = {
  uploadPdf: (file, onProgress) => {
    const form = new FormData()
    form.append('file', file)
    return api.post('/upload/pdf', form, {
      headers: { 'Content-Type': 'multipart/form-data' },
      onUploadProgress: onProgress,
    }).then(r => r.data)
  },
  uploadImage: (file, onProgress) => {
    const form = new FormData()
    form.append('file', file)
    return api.post('/upload/image', form, {
      headers: { 'Content-Type': 'multipart/form-data' },
      onUploadProgress: onProgress,
    }).then(r => r.data)
  },
  uploadAudio: (file, onProgress) => {
    const form = new FormData()
    form.append('file', file)
    return api.post('/upload/audio', form, {
      headers: { 'Content-Type': 'multipart/form-data' },
      onUploadProgress: onProgress,
    }).then(r => r.data)
  },
  uploadCopyright: (file, onProgress) => {
    const form = new FormData()
    form.append('file', file)
    return api.post('/upload/copyright', form, {
      headers: { 'Content-Type': 'multipart/form-data' },
      onUploadProgress: onProgress,
    }).then(r => r.data)
  },
}

export default api
