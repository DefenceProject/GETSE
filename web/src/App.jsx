import { useState, useEffect, createContext, useContext } from 'react'
import { BrowserRouter as Router, Routes, Route, Navigate, Link, useNavigate, useLocation } from 'react-router-dom'
import { useAuth, booksApi, purchasesApi, adminApi, recommendationsApi, notificationsApi, authorApi, faydaApi, uploadApi, walletApi } from './api'
import api from './api'
import { t } from './localization'
import './index.css'

// ─── Language Context ─────────────────────────────────────────────────────────
const LangCtx = createContext({ lang: 'en', toggleLang: () => {} })
const useLang = () => useContext(LangCtx)

// ─── Theme Context (Light / Dark across all dashboards) ─────────────────────
const ThemeCtx = createContext({ theme: 'light', setTheme: () => {}, toggleTheme: () => {} })
const useTheme = () => useContext(ThemeCtx)

// ─── Auth Context ────────────────────────────────────────────────────────────
const AuthCtx = createContext(null)
const useAuthCtx = () => useContext(AuthCtx)

// ─── Auth Guard & Role Home Helper ────────────────────────────────────────────
function getRoleHomePath(userObj) {
  const role = (userObj?.role || '').toUpperCase()
  if (role === 'AUTHOR') {
    return userObj?.is_profile_completed ? '/revenue' : '/profile'
  }
  if (role === 'ADMIN') {
    return '/admin'
  }
  return '/library'
}

function PrivateRoute({ children, allowedRoles }) {
  const { user, loading } = useAuthCtx()
  if (loading) return <div className="loading"><div className="spinner" /></div>
  if (!user) {
    const isAdminOnly = Array.isArray(allowedRoles) && allowedRoles.length === 1 && allowedRoles[0] === 'ADMIN'
    return <Navigate to={isAdminOnly ? '/admin/login' : '/login'} replace />
  }
  if (allowedRoles && !allowedRoles.includes(user.role)) return <Navigate to={getRoleHomePath(user)} replace />
  return children
}

function RootRedirect() {
  const { loading } = useAuthCtx()
  if (loading) return <div className="loading"><div className="spinner" /></div>
  return <HomePage />
}

// ─── App Shell: Collapsible Sidebar + Slim Topbar ───────────────────────────
function AppShell({ children }) {
  const { user, logout } = useAuthCtx()
  const { lang, toggleLang } = useLang()
  const { theme, toggleTheme } = useTheme()
  const navigate = useNavigate()
  const location = useLocation()

  const [sidebarOpen, setSidebarOpen] = useState(true) // desktop expanded/collapsed
  const [mobileOpen, setMobileOpen] = useState(false)  // mobile drawer open/closed
  const [notifications, setNotifications] = useState([])
  const [showNotifDropdown, setShowNotifDropdown] = useState(false)
  const [tokenBalance, setTokenBalance] = useState(null)
  const [showWalletModal, setShowWalletModal] = useState(false)
  const unreadCount = notifications.filter(n => !n.is_read).length

  const isActive = (path) =>
    location.pathname === path || (path !== '/' && location.pathname.startsWith(`${path}/`))

  const handleToggleSidebar = () => {
    if (window.innerWidth <= 1024) {
      setMobileOpen(v => !v)
    } else {
      setSidebarOpen(v => !v)
    }
  }

  const handleLogout = () => {
    setMobileOpen(false)
    logout()
    navigate('/login')
  }

  useEffect(() => {
    setMobileOpen(false)
    setShowNotifDropdown(false)
  }, [location.pathname])

  useEffect(() => {
    if (!user) return
    const fetchNotifsAndWallet = async () => {
      try {
        const [data, wallet] = await Promise.all([
          notificationsApi.getAll().catch(() => []),
          walletApi.getWallet().catch(() => null),
        ])
        setNotifications(data || [])
        if (wallet && wallet.token_balance !== undefined) {
          setTokenBalance(parseFloat(wallet.token_balance || 0))
        }
      } catch {}
    }
    fetchNotifsAndWallet()
    const interval = setInterval(fetchNotifsAndWallet, 30000)
    return () => clearInterval(interval)
  }, [user])

  const initials = ((user?.username || user?.email || 'G')[0] || 'G').toUpperCase()

  return (
    <div className="app-shell">
      {mobileOpen && (
        <div className="sidebar-backdrop" onClick={() => setMobileOpen(false)} />
      )}

      <aside className={`sidebar${sidebarOpen ? '' : ' collapsed'}${mobileOpen ? ' mobile-open' : ''}`}>
        <div className="sidebar-header">
          <Link to="/" className="sidebar-brand">
            <span>📚</span>
            <span>GETSE</span>
          </Link>
          <button
            type="button"
            className="sidebar-close"
            onClick={() => setMobileOpen(false)}
            aria-label="Close sidebar"
          >
            ✕
          </button>
        </div>

        <nav className="sidebar-nav" aria-label="Main navigation">
          <div className="sidebar-group">
            <div className="sidebar-group-label">Discover</div>
            <Link to="/catalog" className={`sidebar-link${isActive('/catalog') ? ' active' : ''}`}>
              <span className="sidebar-link-icon">📚</span>
              <span className="sidebar-link-text">{t(lang, 'catalog')}</span>
            </Link>
            {user && (
              <Link to="/library" className={`sidebar-link${isActive('/library') ? ' active' : ''}`}>
                <span className="sidebar-link-icon">📖</span>
                <span className="sidebar-link-text">{t(lang, 'my_library')}</span>
              </Link>
            )}
            {user && user?.role !== 'AUTHOR' && (
              <Link to="/translator" className={`sidebar-link${isActive('/translator') ? ' active' : ''}`}>
                <span className="sidebar-link-icon">🌐</span>
                <span className="sidebar-link-text">Translator</span>
              </Link>
            )}
            <Link to="/mobile" className={`sidebar-link${isActive('/mobile') ? ' active' : ''}`}>
              <span className="sidebar-link-icon">📱</span>
              <span className="sidebar-link-text">{t(lang, 'mobile_app_nav')}</span>
            </Link>
          </div>

          {user?.role === 'AUTHOR' && (
            <div className="sidebar-group">
              <div className="sidebar-group-label">Author Studio</div>
              <Link to="/revenue" className={`sidebar-link${isActive('/revenue') ? ' active' : ''}`}>
                <span className="sidebar-link-icon">✍️</span>
                <span className="sidebar-link-text">Author Dashboard</span>
              </Link>
              <Link to="/publish" className={`sidebar-link${isActive('/publish') ? ' active' : ''}`}>
                <span className="sidebar-link-icon">📄</span>
                <span className="sidebar-link-text">{t(lang, 'publish')}</span>
              </Link>
              <Link to="/ai-assistant" className={`sidebar-link${isActive('/ai-assistant') ? ' active' : ''}`}>
                <span className="sidebar-link-icon">🤖</span>
                <span className="sidebar-link-text">{t(lang, 'ai_writer')}</span>
              </Link>
              <Link to="/profile" className={`sidebar-link${isActive('/profile') ? ' active' : ''}`}>
                <span className="sidebar-link-icon">👤</span>
                <span className="sidebar-link-text">Profile</span>
                {!user?.is_profile_completed && (
                  <span className="sidebar-dot" title="Payment setup incomplete" />
                )}
              </Link>
            </div>
          )}

          {user?.role === 'ADMIN' && (
            <div className="sidebar-group">
              <div className="sidebar-group-label">Administration</div>
              <Link to="/admin" className={`sidebar-link${isActive('/admin') ? ' active' : ''}`}>
                <span className="sidebar-link-icon">🛡️</span>
                <span className="sidebar-link-text">{t(lang, 'admin')}</span>
              </Link>
            </div>
          )}

          <div className="sidebar-group">
            <div className="sidebar-group-label">Support &amp; Account</div>
            <Link to="/help" className={`sidebar-link${isActive('/help') ? ' active' : ''}`}>
              <span className="sidebar-link-icon">❓</span>
              <span className="sidebar-link-text">{t(lang, 'help')}</span>
            </Link>
            {user && (
              <Link to="/settings" className={`sidebar-link${isActive('/settings') ? ' active' : ''}`}>
                <span className="sidebar-link-icon">⚙️</span>
                <span className="sidebar-link-text">Settings</span>
              </Link>
            )}
          </div>
        </nav>

        <div className="sidebar-footer">
          {user ? (
            <>
              <div className="sidebar-user">
                <div className="sidebar-avatar">{initials}</div>
                <div className="sidebar-user-meta">
                  <div className="sidebar-user-name">{user.username || user.email}</div>
                  <div className="sidebar-user-role">{user.role}</div>
                </div>
              </div>
              <button
                type="button"
                onClick={handleLogout}
                className="btn btn-white btn-sm"
                style={{ width: '100%', justifyContent: 'center' }}
              >
                {t(lang, 'logout')}
              </button>
            </>
          ) : (
            <Link to="/login" className="btn btn-white btn-sm" style={{ width: '100%', justifyContent: 'center' }}>
              {t(lang, 'login_register')}
            </Link>
          )}
        </div>
      </aside>

      <div className={`app-main${sidebarOpen ? '' : ' expanded'}`}>
        <header className="topbar">
          <div className="topbar-left">
            <button
              type="button"
              className="topbar-menu-btn"
              onClick={handleToggleSidebar}
              aria-label="Toggle sidebar navigation"
              aria-expanded={sidebarOpen || mobileOpen}
            >
              ☰
            </button>
            <Link to="/" className="topbar-brand">
              <span>📚</span>
              <span className="topbar-brand-text">GETSE</span>
            </Link>
          </div>

          <div className="topbar-right">
            {user && (
              <>
                <button
                  type="button"
                  className="topbar-wallet-btn"
                  onClick={() => setShowWalletModal(true)}
                  title="GETSE Token Wallet (1 ETB = 1 Token)"
                >
                  <span>🪙</span>
                  <span>{tokenBalance !== null ? tokenBalance.toFixed(0) : '0'}</span>
                  <span className="topbar-wallet-label">Tokens</span>
                </button>

                <div className="notif-wrapper">
                  <button
                    type="button"
                    className="notif-bell"
                    onClick={() => setShowNotifDropdown(v => !v)}
                    title="Notifications"
                    aria-label="Notifications"
                  >
                    <span style={{ fontSize: '1.1rem' }}>🔔</span>
                    {unreadCount > 0 && <span className="notif-badge">{unreadCount}</span>}
                  </button>

                  {showNotifDropdown && (
                    <div className="notif-dropdown">
                      <div className="notif-dropdown-header">
                        <span>Notifications</span>
                        {unreadCount > 0 && (
                          <button onClick={async () => {
                            await notificationsApi.markAllRead()
                            setNotifications(ns => ns.map(n => ({ ...n, is_read: true })))
                          }}>Mark all read</button>
                        )}
                      </div>
                      {notifications.length === 0 ? (
                        <div className="notif-empty">No notifications yet</div>
                      ) : (
                        notifications.map(n => (
                          <div
                            key={n.id}
                            className={`notif-item ${n.is_read ? 'read' : 'unread'}`}
                            onClick={async () => {
                              if (!n.is_read) {
                                await notificationsApi.markRead(n.id)
                                setNotifications(ns => ns.map(x => x.id === n.id ? { ...x, is_read: true } : x))
                              }
                            }}
                          >
                            <div className="notif-title">{n.title}</div>
                            <div className="notif-message">{n.message}</div>
                            <div className="notif-time">{new Date(n.created_at).toLocaleDateString()}</div>
                          </div>
                        ))
                      )}
                    </div>
                  )}
                </div>
              </>
            )}

            <button
              type="button"
              onClick={toggleTheme}
              className="topbar-icon-btn"
              title={theme === 'dark' ? 'Switch to White Theme' : 'Switch to Dark Theme'}
              aria-label="Toggle theme"
            >
              {theme === 'dark' ? '☀️' : '🌙'}
            </button>
            <button
              type="button"
              onClick={toggleLang}
              className="topbar-icon-btn"
              title="Switch Language / ቋንቋ ቀይር"
            >
              {lang === 'en' ? '🇪🇹 አማ' : '🇬🇧 EN'}
            </button>
          </div>
        </header>

        <main className="app-content">
          {children}
        </main>
      </div>

      {showWalletModal && (
        <WalletModal
          onClose={() => setShowWalletModal(false)}
          onBalanceChange={(bal) => setTokenBalance(parseFloat(bal || 0))}
        />
      )}
    </div>
  )
}


// ─── Public Landing / Home Page ──────────────────────────────────────────────
function HomePage() {
  const { user } = useAuthCtx()
  const { lang } = useLang()
  const navigate = useNavigate()
  const [featuredBooks, setFeaturedBooks] = useState([])
  const [loadingBooks, setLoadingBooks] = useState(true)
  const [selectedAuthor, setSelectedAuthor] = useState(null)

  useEffect(() => {
    booksApi.getAll({ limit: 6 })
      .then(data => setFeaturedBooks(Array.isArray(data) ? data : []))
      .catch(() => setFeaturedBooks([]))
      .finally(() => setLoadingBooks(false))
  }, [])

  const readerFeatures = [
    { icon: '🛡️', title: 'DRM-Protected Reading', desc: 'Read paid Ethiopian eBooks and audiobooks safely with offline support for free books.' },
    { icon: '🌐', title: 'Built-in Word Translator', desc: 'Translate words and passages across Amharic, English, Afaan Oromo, and Tigrinya while reading.' },
    { icon: '💳', title: 'Telebirr, CBE & Chapa', desc: 'Top up your GETSE Token Wallet (1 ETB = 1 Token) easily with local Ethiopian payment channels.' },
  ]

  const authorFeatures = [
    { icon: '💰', title: 'Keep 93% Royalties', desc: 'Transparent sales tracking and direct withdrawals to your CBE Bank or Telebirr account.' },
    { icon: '🤖', title: 'AI Editor & 3 Covers', desc: 'Polish manuscripts, translate phrases, and generate 3 AI book covers from your description.' },
    { icon: '🪪', title: 'EIPA & Fayda Verified', desc: 'Protect your intellectual property with automated copyright checks and author verification badges.' },
  ]

  return (
    <>
      <section className="hero">
        <div className="container">
          <div style={{
            display: 'inline-flex', alignItems: 'center', gap: 6,
            padding: '5px 14px', borderRadius: 999, fontSize: '0.8rem', fontWeight: 700,
            background: 'rgba(255,255,255,0.16)', border: '1px solid rgba(255,255,255,0.28)',
            marginBottom: 18,
          }}>
            🇪🇹 Ethiopian Digital Library &amp; Publishing Platform
          </div>
          <h1>{t(lang, 'hero_title')}</h1>
          <p>{t(lang, 'hero_desc')}</p>
          <div className="hero-actions">
            {user?.role === 'AUTHOR' ? (
              <>
                <button className="btn btn-white" onClick={() => navigate('/revenue')}>✍️ Open Author Dashboard</button>
                <button className="btn btn-outline" style={{ color: 'white', borderColor: 'white' }} onClick={() => navigate('/publish')}>📄 Publish PDF Book</button>
                <button className="btn btn-outline" style={{ color: 'white', borderColor: 'white' }} onClick={() => navigate('/ai-assistant')}>🤖 AI Editor &amp; 3 Covers</button>
              </>
            ) : user?.role === 'ADMIN' ? (
              <button className="btn btn-white" onClick={() => navigate('/admin')}>🛡️ Open Admin Panel</button>
            ) : user ? (
              <>
                <button className="btn btn-white" onClick={() => navigate('/library')}>📖 Go to My Library</button>
                <button className="btn btn-outline" style={{ color: 'white', borderColor: 'white' }} onClick={() => navigate('/catalog')}>{t(lang, 'browse_catalog')}</button>
                <button className="btn btn-outline" style={{ color: 'white', borderColor: 'white' }} onClick={() => navigate('/mobile')}>📱 {t(lang, 'mobile_app')}</button>
              </>
            ) : (
              <>
                <button className="btn btn-white" onClick={() => navigate('/catalog')}>{t(lang, 'browse_catalog')}</button>
                <button className="btn btn-outline" style={{ color: 'white', borderColor: 'white' }} onClick={() => navigate('/mobile')}>📱 {t(lang, 'mobile_app')}</button>
                <button className="btn btn-outline" style={{ color: 'white', borderColor: 'white' }} onClick={() => navigate('/login')}>{t(lang, 'get_started')}</button>
              </>
            )}
          </div>
        </div>
      </section>

      <div className="page container" style={{ minHeight: 'auto' }}>
        {/* Key Platform Highlights */}
        <div className="stats-grid" style={{ marginBottom: 48 }}>
          {[
            { value: '93%', label: 'Royalty Share for Authors' },
            { value: '4', label: 'Ethiopian & Global Languages' },
            { value: '1:1', label: 'ETB to GETSE Token Rate' },
            { value: 'DRM', label: 'Protected Paid eBooks' },
          ].map(s => (
            <div key={s.label} className="card stat-card">
              <div className="stat-value">{s.value}</div>
              <div className="stat-label">{s.label}</div>
            </div>
          ))}
        </div>

        {/* Featured Books */}
        <div style={{ marginBottom: 56 }}>
          <div className="section-header">
            <div>
              <div className="section-title">📚 Featured Books</div>
              <div className="section-subtitle">Discover newly published Amharic, English, Afaan Oromo &amp; Tigrinya books.</div>
            </div>
            <button type="button" className="btn btn-outline btn-sm" onClick={() => navigate('/catalog')}>
              View All Books →
            </button>
          </div>

          {loadingBooks ? (
            <div className="loading" style={{ padding: 36 }}><div className="spinner" /></div>
          ) : featuredBooks.length === 0 ? (
            <div className="card" style={{ textAlign: 'center', color: 'var(--text-muted)' }}>
              New books are being published soon. Check the catalog or register as an author to publish the first title!
            </div>
          ) : (
            <div className="books-grid">
              {featuredBooks.map(book => (
                <div
                  key={book.id}
                  className="book-card"
                  style={{ cursor: 'pointer' }}
                  onClick={() => navigate('/catalog')}
                >
                  {book.cover_image_url ? (
                    <img src={book.cover_image_url} alt={book.title} className="book-cover-img" />
                  ) : (
                    <div className="book-cover" style={{ fontSize: '3.5rem' }}>{book.book_type === 'AUDIOBOOK' ? '🎧' : '📖'}</div>
                  )}
                  <div className="book-info">
                    <div className="book-title">{book.title}</div>
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation()
                        setSelectedAuthor({
                          id: book.author_id,
                          username: book.author_name,
                          avatar_url: book.author_avatar_url,
                          bio: book.author_bio,
                          fayda_verified: book.author_fayda_verified,
                        })
                      }}
                      style={{
                        background: 'none', border: 'none', padding: 0, cursor: 'pointer',
                        display: 'inline-flex', alignItems: 'center', gap: 5,
                        color: 'var(--primary)', fontSize: '0.84rem', fontWeight: 600,
                        marginBottom: 8, textAlign: 'left',
                      }}
                    >
                      {book.author_avatar_url && (
                        <img
                          src={book.author_avatar_url}
                          alt={book.author_name}
                          style={{ width: 18, height: 18, borderRadius: '50%', objectFit: 'cover', flexShrink: 0 }}
                          onError={e => { e.target.style.display = 'none' }}
                        />
                      )}
                      <span style={{ textDecoration: 'underline' }}>{t(lang, 'by')} {book.author_name}</span>
                    </button>
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 6 }}>
                      <span className="book-price" style={book.is_free ? { color: '#16a34a' } : undefined}>
                        {book.is_free ? 'FREE' : `${book.price} ETB`}
                      </span>
                      <span className="book-language">{book.language}</span>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* For Readers & For Authors */}
        <div className="grid-2-lg" style={{ marginBottom: 48 }}>
          <div className="card">
            <div className="section-title" style={{ marginBottom: 14, color: 'var(--primary)' }}>📖 Built for Readers</div>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
              {readerFeatures.map(f => (
                <div key={f.title} style={{ display: 'flex', gap: 12, alignItems: 'flex-start' }}>
                  <span style={{ fontSize: '1.5rem', flexShrink: 0 }}>{f.icon}</span>
                  <div>
                    <div style={{ fontWeight: 700, fontSize: '0.95rem' }}>{f.title}</div>
                    <div style={{ fontSize: '0.86rem', color: 'var(--text-muted)' }}>{f.desc}</div>
                  </div>
                </div>
              ))}
            </div>
          </div>

          <div className="card">
            <div className="section-title" style={{ marginBottom: 14, color: 'var(--primary)' }}>✍️ Built for Authors</div>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
              {authorFeatures.map(f => (
                <div key={f.title} style={{ display: 'flex', gap: 12, alignItems: 'flex-start' }}>
                  <span style={{ fontSize: '1.5rem', flexShrink: 0 }}>{f.icon}</span>
                  <div>
                    <div style={{ fontWeight: 700, fontSize: '0.95rem' }}>{f.title}</div>
                    <div style={{ fontSize: '0.86rem', color: 'var(--text-muted)' }}>{f.desc}</div>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>

        {/* Bottom CTA Banner */}
        {!user && (
          <div className="card" style={{
            background: 'linear-gradient(135deg, var(--primary-dark), var(--primary))',
            color: 'white',
            textAlign: 'center',
            padding: '36px 24px',
            marginBottom: 40,
          }}>
            <h2 style={{ margin: '0 0 8px', fontSize: '1.6rem' }}>Ready to Start Reading or Publishing?</h2>
            <p style={{ margin: '0 auto 20px', maxWidth: 560, opacity: 0.9 }}>
              Download the Android app to read on the go, or create an author account to publish your book and earn 93% royalties.
            </p>
            <div className="hero-actions">
              <button type="button" className="btn btn-white" onClick={() => navigate('/login')}>Create Author Account</button>
              <button type="button" className="btn btn-outline" style={{ color: 'white', borderColor: 'white' }} onClick={() => navigate('/mobile')}>
                📥 Download Reader App
              </button>
            </div>
          </div>
        )}
      </div>

      {/* Simple Public Footer */}
      <footer style={{
        borderTop: '1px solid var(--border)',
        background: 'var(--surface)',
        padding: '24px 0',
      }}>
        <div className="container" style={{
          display: 'flex', justifyContent: 'space-between', alignItems: 'center',
          gap: 16, flexWrap: 'wrap', fontSize: '0.86rem', color: 'var(--text-muted)',
        }}>
          <div style={{ fontWeight: 700, color: 'var(--primary)' }}>📚 GETSE Digital Library</div>
          <div style={{ display: 'flex', gap: 18, flexWrap: 'wrap' }}>
            <Link to="/catalog">Catalog</Link>
            <Link to="/mobile">Mobile App</Link>
            <Link to="/help">Help &amp; FAQ</Link>
            {!user && <Link to="/login">Sign In</Link>}
          </div>
          <div>© {new Date().getFullYear()} GETSE. All rights reserved.</div>
        </div>
      </footer>

      {selectedAuthor && (
        <AuthorPublicModal
          authorId={selectedAuthor.id}
          fallbackAuthor={selectedAuthor}
          onClose={() => setSelectedAuthor(null)}
        />
      )}
    </>
  )
}

// ─── Login / Register Page ────────────────────────────────────────────────────
function LoginPage() {
  const [mode, setMode] = useState('login')
  const [form, setForm] = useState({ username: '', email: '', password: '', role: 'READER', otp: '' })
  const [otpSent, setOtpSent] = useState(false)
  const [otpInfo, setOtpInfo] = useState('')
  const [devOtpHint, setDevOtpHint] = useState('')
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(false)
  const { user: currentUser, loading: authLoading, login, sendOtp, register, forgotPasswordOtp, otpLogin } = useAuthCtx()
  const { lang } = useLang()
  const navigate = useNavigate()

  useEffect(() => {
    if (!authLoading && currentUser) {
      navigate(getRoleHomePath(currentUser), { replace: true })
    }
  }, [authLoading, currentUser, navigate])

  const change = (e) => setForm(f => ({ ...f, [e.target.name]: e.target.value }))

  const isStrongPassword = (pwd) =>
    pwd.length >= 8 && /[A-Z]/.test(pwd) && /[a-z]/.test(pwd) && /[0-9]/.test(pwd)

  const navigateAfterAuth = (userObj) => {
    navigate(getRoleHomePath(userObj), { replace: true })
  }

  const handleRequestForgotOtp = async () => {
    setError('')
    setOtpInfo('')
    setDevOtpHint('')
    if (!form.email.trim()) {
      setError('Please enter your account email address.')
      return
    }
    setLoading(true)
    try {
      const res = await forgotPasswordOtp(form.email.trim())
      setOtpSent(true)
      setOtpInfo(res.message || `One-time login OTP sent to ${form.email}`)
      if (res.dev_otp) setDevOtpHint(res.dev_otp)
    } catch (err) {
      setError(err.response?.data?.message || 'Failed to send one-time login OTP.')
    } finally {
      setLoading(false)
    }
  }

  const handleRequestOtp = async () => {
    setError('')
    setOtpInfo('')
    setDevOtpHint('')
    if (!isStrongPassword(form.password)) {
      setError('Password must be at least 8 characters and include uppercase, lowercase, and a number.')
      return
    }
    setLoading(true)
    try {
      const res = await sendOtp(form.username, form.email, form.password, form.role)
      setOtpSent(true)
      setOtpInfo(res.message || `6-digit verification code sent to ${form.email}`)
      if (res.dev_otp) setDevOtpHint(res.dev_otp)
    } catch (err) {
      setError(err.response?.data?.message || 'Failed to send verification OTP.')
    } finally {
      setLoading(false)
    }
  }

  const submit = async (e) => {
    e.preventDefault()
    setError('')
    if (mode === 'forgot') {
      if (!otpSent) {
        await handleRequestForgotOtp()
        return
      }
      if (!/^\d{6}$/.test((form.otp || '').trim())) {
        setError('Please enter the 6-digit one-time login OTP.')
        return
      }
      setLoading(true)
      try {
        const loggedUser = await otpLogin(form.email.trim(), form.otp.trim())
        navigateAfterAuth(loggedUser)
      } catch (err) {
        setError(err.response?.data?.message || 'OTP login failed. Please check the code and try again.')
      } finally {
        setLoading(false)
      }
      return
    }
    if (mode === 'register' && form.role === 'READER') {
      navigate('/mobile')
      return
    }
    if (mode === 'register' && !otpSent) {
      await handleRequestOtp()
      return
    }
    setLoading(true)
    try {
      if (mode === 'login') {
        const loggedUser = await login(form.email, form.password)
        navigateAfterAuth(loggedUser)
      } else {
        if (!/^\d{6}$/.test((form.otp || '').trim())) {
          setError('Please enter the 6-digit OTP sent to your email.')
          setLoading(false)
          return
        }
        const registeredUser = await register(form.username, form.email, form.password, form.role, form.otp.trim())
        navigateAfterAuth(registeredUser)
      }
    } catch (err) {
      setError(err.response?.data?.message || 'Something went wrong')
    }
    setLoading(false)
  }

  return (
    <div className="page" style={{display:'flex',alignItems:'center',justifyContent:'center',minHeight:'80vh',padding:'40px 16px'}}>
      <div className="card" style={{width:'100%',maxWidth:480,boxShadow:'0 10px 30px rgba(0,0,0,0.08)'}}>
        <h2 style={{textAlign:'center',marginBottom:8,color:'var(--primary)'}}>
          {mode === 'forgot'
            ? 'One-Time OTP Login'
            : mode === 'login'
              ? t(lang, 'welcome_back')
              : t(lang, 'create_account')}
        </h2>
        <p style={{textAlign:'center',color:'var(--text-muted)',marginBottom:20,fontSize:'0.9rem'}}>
          {mode === 'forgot'
            ? 'Receive a 6-digit OTP to log in once, then reset your password.'
            : mode === 'login'
              ? t(lang, 'signin_prompt')
              : t(lang, 'join_prompt')}
        </p>

        {error && <div className="alert alert-error">{error}</div>}

        {/* In Register mode: Role Switcher */}
        {mode === 'register' && (
          <div style={{display:'flex',gap:8,marginBottom:22,background:'rgba(0,100,0,0.05)',padding:5,borderRadius:10}}>
            <button
              type="button"
              onClick={() => setForm(f => ({ ...f, role: 'READER' }))}
              style={{
                flex:1,
                padding:'10px 14px',
                borderRadius:8,
                border:'none',
                fontWeight:700,
                fontSize:'0.88rem',
                cursor:'pointer',
                display:'flex',
                alignItems:'center',
                justifyContent:'center',
                gap:6,
                background: form.role === 'READER' ? 'var(--primary)' : 'transparent',
                color: form.role === 'READER' ? 'white' : 'var(--text-muted)',
                transition:'all 0.2s ease',
              }}
            >
              <span>📱</span> {t(lang, 'reader')}
            </button>
            <button
              type="button"
              onClick={() => setForm(f => ({ ...f, role: 'AUTHOR' }))}
              style={{
                flex:1,
                padding:'10px 14px',
                borderRadius:8,
                border:'none',
                fontWeight:700,
                fontSize:'0.88rem',
                cursor:'pointer',
                display:'flex',
                alignItems:'center',
                justifyContent:'center',
                gap:6,
                background: form.role === 'AUTHOR' ? 'var(--primary)' : 'transparent',
                color: form.role === 'AUTHOR' ? 'white' : 'var(--text-muted)',
                transition:'all 0.2s ease',
              }}
            >
              <span>✍️</span> {t(lang, 'author')}
            </button>
          </div>
        )}

        {/* ─── Reader Registration: Dedicated Mobile App Redirection Card ─── */}
        {mode === 'register' && form.role === 'READER' ? (
          <div style={{
            background:'linear-gradient(135deg, #f0fdf4 0%, #e0f2fe 100%)',
            border:'1.5px solid #0284c7',
            borderRadius:14,
            padding:24,
            textAlign:'center',
            marginBottom:16
          }}>
            <div style={{fontSize:'3rem',marginBottom:8}}>📱</div>
            <div style={{fontSize:'1.15rem',fontWeight:800,color:'#0369a1',marginBottom:6}}>
              {t(lang, 'reader_portal_title')}
            </div>
            <p style={{fontSize:'0.88rem',color:'#334155',lineHeight:1.6,marginBottom:20}}>
              {t(lang, 'reader_portal_desc')}
            </p>

            {/* Quick Action Buttons */}
            <div style={{display:'flex',flexDirection:'column',gap:10,marginBottom:20}}>
              <a
                href="https://github.com/DefenceProject/GETSE/releases/download/v1.0.0/app-release.apk"
                className="btn btn-primary"
                download
                style={{
                  display:'flex',
                  alignItems:'center',
                  justifyContent:'center',
                  gap:8,
                  padding:'13px',
                  fontWeight:700,
                  fontSize:'0.95rem',
                  textDecoration:'none',
                  borderRadius:10
                }}
              >
                📥 {t(lang, 'download_reader_app')}
              </a>
              <a
                href="getse://register"
                className="btn btn-outline"
                style={{
                  display:'flex',
                  alignItems:'center',
                  justifyContent:'center',
                  gap:8,
                  padding:'11px',
                  fontWeight:600,
                  fontSize:'0.88rem',
                  textDecoration:'none',
                  background:'white',
                  borderColor:'#0ea5e9',
                  color:'#0284c7',
                  borderRadius:10
                }}
              >
                🚀 {t(lang, 'open_mobile_app')}
              </a>
            </div>

            {/* Visual QR Code Scanner */}
            <div style={{background:'white',padding:'16px',borderRadius:12,border:'1px solid #bae6fd',display:'inline-block',margin:'0 auto'}}>
              <svg width="120" height="120" viewBox="0 0 100 100" style={{display:'block'}}>
                <rect width="100" height="100" fill="white" />
                <rect x="5" y="5" width="28" height="28" fill="#006400" rx="3" />
                <rect x="9" y="9" width="20" height="20" fill="white" rx="2" />
                <rect x="13" y="13" width="12" height="12" fill="#006400" rx="1" />

                <rect x="67" y="5" width="28" height="28" fill="#006400" rx="3" />
                <rect x="71" y="9" width="20" height="20" fill="white" rx="2" />
                <rect x="75" y="13" width="12" height="12" fill="#006400" rx="1" />

                <rect x="5" y="67" width="28" height="28" fill="#006400" rx="3" />
                <rect x="9" y="71" width="20" height="20" fill="white" rx="2" />
                <rect x="13" y="75" width="12" height="12" fill="#006400" rx="1" />

                <rect x="40" y="8" width="6" height="6" fill="#0284c7" />
                <rect x="50" y="8" width="8" height="6" fill="#006400" />
                <rect x="40" y="20" width="12" height="6" fill="#006400" />
                <rect x="46" y="32" width="6" height="8" fill="#0284c7" />
                <rect x="10" y="40" width="8" height="6" fill="#006400" />
                <rect x="24" y="40" width="6" height="12" fill="#0284c7" />
                <rect x="36" y="44" width="16" height="6" fill="#006400" />
                <rect x="58" y="40" width="8" height="8" fill="#0284c7" />
                <rect x="72" y="40" width="14" height="6" fill="#006400" />
                <rect x="44" y="56" width="10" height="10" fill="#006400" />
                <rect x="60" y="56" width="6" height="14" fill="#0284c7" />
                <rect x="72" y="56" width="14" height="8" fill="#006400" />
                <rect x="40" y="74" width="8" height="14" fill="#006400" />
                <rect x="54" y="76" width="14" height="6" fill="#0284c7" />
                <rect x="74" y="72" width="16" height="14" fill="#006400" />
              </svg>
              <div style={{fontSize:'0.75rem',color:'#64748b',marginTop:6,fontWeight:600}}>
                {t(lang, 'scan_qr_prompt')}
              </div>
            </div>

            {/* Author switch option */}
            <div style={{marginTop:18,borderTop:'1px solid #bae6fd',paddingTop:14,fontSize:'0.82rem',color:'#475569'}}>
              <span>{t(lang, 'author_register_prompt')}</span><br/>
              <button
                type="button"
                onClick={() => setForm(f => ({ ...f, role: 'AUTHOR' }))}
                style={{
                  background:'transparent',
                  border:'none',
                  color:'#0369a1',
                  fontWeight:700,
                  cursor:'pointer',
                  marginTop:4,
                  fontSize:'0.82rem',
                  textDecoration:'underline'
                }}
              >
                ✍️ {t(lang, 'reader_switch_cta')} →
              </button>
            </div>
          </div>
        ) : (
          /* ─── Login Form OR Author Registration Form ─── */
          <form onSubmit={submit}>
            {mode === 'register' && form.role === 'AUTHOR' && !otpSent && (
              <>
                <div style={{
                  background:'rgba(0,100,0,0.06)',
                  padding:'10px 12px',
                  borderRadius:8,
                  marginBottom:16,
                  fontSize:'0.82rem',
                  color:'var(--primary)',
                  fontWeight:600
                }}>
                  ✍️ {t(lang, 'author_badge')} — Email OTP verification + CBE &amp; Telebirr setup before publishing.
                </div>
                <div className="form-group">
                  <label className="form-label">{t(lang, 'username')}</label>
                  <input name="username" value={form.username} onChange={change} className="form-input" placeholder="e.g. kebede_author" required />
                </div>
              </>
            )}

            {(!otpSent || mode === 'login') && (
              <>
                <div className="form-group">
                  <label className="form-label">{t(lang, 'email')}</label>
                  <input type="email" name="email" value={form.email} onChange={change} className="form-input" placeholder="name@example.com" required />
                </div>

                {mode !== 'forgot' && (
                  <div className="form-group">
                    <label className="form-label">{t(lang, 'password')}</label>
                    <input
                      type="password"
                      name="password"
                      value={form.password}
                      onChange={change}
                      className="form-input"
                      placeholder="••••••••"
                      required
                      minLength={mode === 'register' ? 8 : 6}
                    />
                    {mode === 'register' && (
                      <div style={{fontSize:'0.74rem', color:'var(--text-muted)', marginTop:4}}>
                        Use 8+ chars with uppercase, lowercase, and a number.
                      </div>
                    )}
                    {mode === 'login' && (
                      <div style={{textAlign:'right', marginTop:6}}>
                        <button
                          type="button"
                          onClick={() => {
                            setError('')
                            setOtpSent(false)
                            setOtpInfo('')
                            setDevOtpHint('')
                            setForm(f => ({ ...f, otp: '' }))
                            setMode('forgot')
                          }}
                          style={{background:'none', border:'none', color:'var(--primary)', fontWeight:700, fontSize:'0.8rem', cursor:'pointer'}}
                        >
                          Forgot password? Sign in with Email OTP →
                        </button>
                      </div>
                    )}
                  </div>
                )}
              </>
            )}

            {(mode === 'register' || mode === 'forgot') && otpSent && (
              <div style={{background:'#f0fdf4', border:'1.5px solid #16a34a', borderRadius:10, padding:16, marginBottom:16}}>
                <div style={{fontWeight:800, color:'#14532d', marginBottom:6}}>
                  {mode === 'forgot' ? '🔐 One-Time Login Code' : '📧 Verify Your Email Address'}
                </div>
                <div style={{fontSize:'0.82rem', color:'#374151', marginBottom:10}}>
                  {otpInfo || `Enter the 6-digit OTP sent to ${form.email}`}
                </div>
                {devOtpHint && (
                  <div style={{background:'#fffbeb', border:'1px solid #f59e0b', borderRadius:6, padding:'6px 10px', marginBottom:10, fontSize:'0.82rem', color:'#92400e'}}>
                    Local Test OTP Preview: <strong style={{letterSpacing:2}}>{devOtpHint}</strong>
                  </div>
                )}
                <div className="form-group" style={{marginBottom:10}}>
                  <label className="form-label">6-Digit OTP Code</label>
                  <input
                    name="otp"
                    value={form.otp}
                    onChange={change}
                    className="form-input"
                    placeholder="123456"
                    maxLength={6}
                    required
                    style={{textAlign:'center', fontSize:'1.3rem', fontWeight:800, letterSpacing:6}}
                  />
                </div>
                <div style={{display:'flex', justifyContent:'space-between', fontSize:'0.8rem'}}>
                  <button
                    type="button"
                    onClick={() => { setOtpSent(false); setForm(f => ({ ...f, otp: '' })) }}
                    style={{background:'none', border:'none', color:'#475569', fontWeight:600, cursor:'pointer'}}
                  >
                    ← {mode === 'forgot' ? 'Change Email' : 'Edit Details'}
                  </button>
                  <button
                    type="button"
                    onClick={mode === 'forgot' ? handleRequestForgotOtp : handleRequestOtp}
                    disabled={loading}
                    style={{background:'none', border:'none', color:'var(--primary)', fontWeight:700, cursor:'pointer'}}
                  >
                    ↻ Resend OTP
                  </button>
                </div>
              </div>
            )}

            <button className="btn btn-primary" style={{width:'100%',justifyContent:'center',padding:'14px',fontWeight:700}} disabled={loading}>
              {loading
                ? t(lang, 'please_wait')
                : mode === 'forgot'
                  ? (otpSent ? '✓ Verify OTP & One-Time Login' : '📧 Send One-Time Login OTP →')
                  : mode === 'login'
                    ? t(lang, 'login')
                    : otpSent
                      ? '✓ Verify OTP & Create Author Account'
                      : '📧 Send Email Verification OTP →'}
            </button>
          </form>
        )}

        <p style={{textAlign:'center',marginTop:16,fontSize:'0.9rem',color:'var(--text-muted)'}}>
          {mode === 'forgot' ? (
            <span
              style={{color:'var(--primary)',fontWeight:700,cursor:'pointer'}}
              onClick={() => {
                setError('')
                setOtpSent(false)
                setOtpInfo('')
                setDevOtpHint('')
                setMode('login')
              }}
            >
              ← Back to Password Login
            </span>
          ) : (
            <>
              {mode === 'login' ? `${t(lang, 'no_account')} ` : `${t(lang, 'has_account')} `}
              <span style={{color:'var(--primary)',fontWeight:700,cursor:'pointer'}} onClick={() => {
                setError('')
                setOtpSent(false)
                setMode(m => m === 'login' ? 'register' : 'login')
              }}>
                {mode === 'login' ? t(lang, 'register') : t(lang, 'login')}
              </span>
            </>
          )}
        </p>
      </div>
    </div>
  )
}

// ─── Dedicated Admin Login Portal (Password + Email OTP 2FA) ─────────────────
function AdminLoginPage() {
  const { user: currentUser, loading: authLoading, adminLogin, verifyAdminOtp } = useAuthCtx()
  const navigate = useNavigate()
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [otp, setOtp] = useState('')
  const [otpSent, setOtpSent] = useState(false)
  const [otpInfo, setOtpInfo] = useState('')
  const [devOtpHint, setDevOtpHint] = useState('')
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(false)

  useEffect(() => {
    if (!authLoading && currentUser) {
      navigate(getRoleHomePath(currentUser), { replace: true })
    }
  }, [authLoading, currentUser, navigate])

  const submitStep1 = async (e) => {
    e.preventDefault()
    setError('')
    setOtpInfo('')
    setDevOtpHint('')
    setLoading(true)
    try {
      const res = await adminLogin(email.trim(), password)
      setOtpSent(true)
      setOtpInfo(res.message || `6-digit Admin 2FA code sent to ${email.trim()}`)
      if (res.dev_otp) setDevOtpHint(res.dev_otp)
    } catch (err) {
      setError(err.response?.data?.message || 'Administrator sign-in failed.')
    } finally {
      setLoading(false)
    }
  }

  const submitStep2 = async (e) => {
    e.preventDefault()
    setError('')
    if (!/^\d{6}$/.test(otp.trim())) {
      setError('Please enter the 6-digit Admin 2FA verification code.')
      return
    }
    setLoading(true)
    try {
      const adminUser = await verifyAdminOtp(email.trim(), otp.trim())
      navigate(getRoleHomePath(adminUser), { replace: true })
    } catch (err) {
      setError(err.response?.data?.message || 'Invalid or expired 2FA code.')
    } finally {
      setLoading(false)
    }
  }

  return (
    <div className="page" style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', minHeight: '80vh', padding: '40px 16px' }}>
      <div className="card" style={{ width: '100%', maxWidth: 440, borderTop: '4px solid #dc2626', boxShadow: '0 12px 32px rgba(0,0,0,0.1)' }}>
        <div style={{ textAlign: 'center', marginBottom: 18 }}>
          <div style={{ fontSize: '2.4rem', marginBottom: 6 }}>🛡️</div>
          <h2 style={{ margin: 0, color: 'var(--text)', fontSize: '1.4rem' }}>Administrator Portal</h2>
          <p style={{ color: 'var(--text-muted)', fontSize: '0.85rem', marginTop: 6 }}>
            Protected with rate limiting, lockout, and mandatory Email OTP 2FA.
          </p>
        </div>

        {error && <div className="alert alert-error">{error}</div>}

        {!otpSent ? (
          <form onSubmit={submitStep1}>
            <div className="form-group">
              <label className="form-label">Administrator Email</label>
              <input
                type="email"
                className="form-input"
                value={email}
                onChange={e => setEmail(e.target.value)}
                placeholder="admin@domain.com"
                autoComplete="username"
                required
              />
            </div>
            <div className="form-group">
              <label className="form-label">Password</label>
              <input
                type="password"
                className="form-input"
                value={password}
                onChange={e => setPassword(e.target.value)}
                placeholder="••••••••"
                autoComplete="current-password"
                required
              />
            </div>
            <button className="btn btn-primary" style={{ width: '100%', justifyContent: 'center', padding: 13, background: '#991b1b' }} disabled={loading}>
              {loading ? 'Verifying...' : '🔐 Continue to 2FA Verification'}
            </button>
          </form>
        ) : (
          <form onSubmit={submitStep2}>
            <div style={{ background: '#fef2f2', border: '1.5px solid #fca5a5', borderRadius: 10, padding: 14, marginBottom: 16 }}>
              <div style={{ fontWeight: 800, color: '#991b1b', marginBottom: 4 }}>2-Factor Verification Required</div>
              <div style={{ fontSize: '0.82rem', color: '#475569' }}>{otpInfo}</div>
              {devOtpHint && (
                <div style={{ marginTop: 8, background: '#fffbeb', border: '1px solid #f59e0b', borderRadius: 6, padding: '6px 10px', fontSize: '0.82rem', color: '#92400e' }}>
                  Local Test OTP Preview: <strong style={{ letterSpacing: 2 }}>{devOtpHint}</strong>
                </div>
              )}
            </div>
            <div className="form-group">
              <label className="form-label">6-Digit 2FA Code</label>
              <input
                type="text"
                className="form-input"
                value={otp}
                onChange={e => setOtp(e.target.value.replace(/\D/g, '').slice(0, 6))}
                placeholder="123456"
                maxLength={6}
                required
                style={{ textAlign: 'center', fontSize: '1.35rem', fontWeight: 800, letterSpacing: 6 }}
              />
            </div>
            <button className="btn btn-primary" style={{ width: '100%', justifyContent: 'center', padding: 13, background: '#991b1b' }} disabled={loading}>
              {loading ? 'Checking Code...' : '✓ Verify & Enter Admin Panel'}
            </button>
            <button
              type="button"
              onClick={() => { setOtpSent(false); setOtp(''); setDevOtpHint(''); setError('') }}
              style={{ width: '100%', marginTop: 10, background: 'none', border: 'none', color: 'var(--text-muted)', fontSize: '0.85rem', cursor: 'pointer' }}
            >
              ← Back to Credentials
            </button>
          </form>
        )}
      </div>
    </div>
  )
}

// ─── Mobile App Download & Reader Information Page ────────────────────────────
function MobileDownloadPage() {
  const { lang } = useLang()

  return (
    <div className="page container" style={{maxWidth: 900, padding:'40px 20px'}}>
      {/* Header Banner */}
      <div className="mobile-banner" style={{
        background:'linear-gradient(135deg, #006400 0%, #0284c7 100%)',
        color:'white',
        borderRadius:20,
        marginBottom:40,
        textAlign:'center',
        boxShadow:'0 15px 35px rgba(0,100,0,0.2)'
      }}>
        <div style={{fontSize:'3.5rem', marginBottom:12}}>📱</div>
        <h1 style={{fontWeight:800, marginBottom:12}}>
          {t(lang, 'download_page_title')}
        </h1>
        <p style={{fontSize:'1.1rem', opacity:0.95, maxWidth:640, margin:'0 auto 28px', lineHeight:1.6}}>
          {t(lang, 'download_page_subtitle')}
        </p>

        <div style={{display:'flex', gap:14, justifyContent:'center', flexWrap:'wrap'}}>
          <a
            href="https://github.com/DefenceProject/GETSE/releases/download/v1.0.0/app-release.apk"
            download
            className="btn btn-white"
            style={{padding:'14px 28px', fontSize:'1rem', fontWeight:700, textDecoration:'none'}}
          >
            📥 {t(lang, 'download_reader_app')}
          </a>
          <a
            href="getse://open"
            className="btn btn-outline"
            style={{color:'white', borderColor:'white', padding:'14px 28px', fontSize:'1rem', fontWeight:700, textDecoration:'none'}}
          >
            🚀 {t(lang, 'open_mobile_app')}
          </a>
        </div>
      </div>

      {/* Feature Highlights Grid */}
      <div style={{display:'grid', gridTemplateColumns:'repeat(auto-fit, minmax(min(100%, 260px), 1fr))', gap:20, marginBottom:40}}>
        {[
          { icon: '🛡️', title: t(lang, 'feature_drm_title'), desc: t(lang, 'feature_drm_desc') },
          { icon: '📖', title: t(lang, 'feature_offline_title'), desc: t(lang, 'feature_offline_desc') },
          { icon: '💳', title: t(lang, 'feature_payment_title'), desc: t(lang, 'feature_payment_desc') },
          { icon: '🌍', title: t(lang, 'feature_bilingual_title'), desc: t(lang, 'feature_bilingual_desc') },
        ].map((feat, idx) => (
          <div key={idx} className="card" style={{padding:24, borderRadius:14, border:'1px solid rgba(0,0,0,0.06)'}}>
            <div style={{fontSize:'2rem', marginBottom:12}}>{feat.icon}</div>
            <div style={{fontWeight:700, fontSize:'1.05rem', marginBottom:8, color:'var(--text-primary)'}}>
              {feat.title}
            </div>
            <div style={{fontSize:'0.88rem', color:'var(--text-muted)', lineHeight:1.6}}>
              {feat.desc}
            </div>
          </div>
        ))}
      </div>

      {/* QR Code and Quick Install Section */}
      <div className="card" style={{display:'flex', alignItems:'center', justifyContent:'space-between', padding:32, gap:24, flexWrap:'wrap', borderRadius:16}}>
        <div style={{flex:1, minWidth:260}}>
          <h3 style={{fontSize:'1.3rem', fontWeight:700, marginBottom:8, color:'var(--primary)'}}>
            Scan to Install on Android
          </h3>
          <p style={{color:'var(--text-muted)', fontSize:'0.92rem', lineHeight:1.6, marginBottom:16}}>
            Scan the QR code with your phone camera to download the APK directly. Once installed, log in with your reader account to start reading Amharic and English books with DRM protection!
          </p>
          <div style={{display:'inline-flex', alignItems:'center', gap:8, background:'rgba(0,100,0,0.06)', padding:'8px 14px', borderRadius:8, fontSize:'0.85rem', color:'var(--primary)', fontWeight:600}}>
            ✓ Compatible with Android 8.0 and above
          </div>
        </div>

        <div style={{background:'#f8fafc', padding:18, borderRadius:14, border:'1.5px solid #e2e8f0', textAlign:'center'}}>
          <svg width="140" height="140" viewBox="0 0 100 100" style={{display:'block'}}>
            <rect width="100" height="100" fill="white" />
            <rect x="5" y="5" width="28" height="28" fill="#006400" rx="3" />
            <rect x="9" y="9" width="20" height="20" fill="white" rx="2" />
            <rect x="13" y="13" width="12" height="12" fill="#006400" rx="1" />

            <rect x="67" y="5" width="28" height="28" fill="#006400" rx="3" />
            <rect x="71" y="9" width="20" height="20" fill="white" rx="2" />
            <rect x="75" y="13" width="12" height="12" fill="#006400" rx="1" />

            <rect x="5" y="67" width="28" height="28" fill="#006400" rx="3" />
            <rect x="9" y="71" width="20" height="20" fill="white" rx="2" />
            <rect x="13" y="75" width="12" height="12" fill="#006400" rx="1" />

            <rect x="40" y="8" width="6" height="6" fill="#0284c7" />
            <rect x="50" y="8" width="8" height="6" fill="#006400" />
            <rect x="40" y="20" width="12" height="6" fill="#006400" />
            <rect x="46" y="32" width="6" height="8" fill="#0284c7" />
            <rect x="10" y="40" width="8" height="6" fill="#006400" />
            <rect x="24" y="40" width="6" height="12" fill="#0284c7" />
            <rect x="36" y="44" width="16" height="6" fill="#006400" />
            <rect x="58" y="40" width="8" height="8" fill="#0284c7" />
            <rect x="72" y="40" width="14" height="6" fill="#006400" />
            <rect x="44" y="56" width="10" height="10" fill="#006400" />
            <rect x="60" y="56" width="6" height="14" fill="#0284c7" />
            <rect x="72" y="56" width="14" height="8" fill="#006400" />
            <rect x="40" y="74" width="8" height="14" fill="#006400" />
            <rect x="54" y="76" width="14" height="6" fill="#0284c7" />
            <rect x="74" y="72" width="16" height="14" fill="#006400" />
          </svg>
          <div style={{fontSize:'0.75rem', color:'#64748b', marginTop:8, fontWeight:600}}>
            {t(lang, 'scan_to_download')}
          </div>
        </div>
      </div>
    </div>
  )
}

// ─── GETSE Token Wallet Modal (Chapa Pay + Telebirr / CBE Birr) ────────────────
function WalletModal({ onClose, onBalanceChange }) {
  const [wallet, setWallet] = useState({ token_balance: 0, gateway_mode: 'CHAPA_TEST_MODE', transactions: [] })
  const [amount, setAmount] = useState('100')
  const [provider, setProvider] = useState('TELEBIRR')
  const [identifier, setIdentifier] = useState('0911223344')
  const [pendingDeposit, setPendingDeposit] = useState(null)
  const [loading, setLoading] = useState(false)
  const [statusMsg, setStatusMsg] = useState('')
  const [error, setError] = useState('')

  const loadWallet = async () => {
    try {
      const data = await walletApi.getWallet()
      setWallet(data)
      if (onBalanceChange) onBalanceChange(data.token_balance)
    } catch {}
  }

  useEffect(() => { loadWallet() }, [])

  const startDeposit = async (e) => {
    e.preventDefault()
    setError('')
    setStatusMsg('')
    setLoading(true)
    try {
      const res = await walletApi.initiateDeposit(parseFloat(amount), provider, identifier)
      setPendingDeposit(res)
    } catch (err) {
      setError(err.response?.data?.message || 'Could not initialize Chapa deposit')
    } finally {
      setLoading(false)
    }
  }

  const verifyDeposit = async (testApprove) => {
    if (!pendingDeposit?.tx_ref) return
    setError('')
    setLoading(true)
    try {
      const res = await walletApi.verifyDeposit(pendingDeposit.tx_ref, testApprove)
      setStatusMsg(`✅ ${res.message}`)
      setPendingDeposit(null)
      await loadWallet()
    } catch (err) {
      setError(err.response?.data?.message || 'Verification failed')
    } finally {
      setLoading(false)
    }
  }

  return (
    <div className="modal-overlay" onClick={onClose}>
      <div className="modal-card" style={{maxWidth:520, maxHeight:'90vh', overflowY:'auto'}} onClick={e => e.stopPropagation()}>
        <div className="modal-header">
          <h3>🪙 GETSE Token Wallet (Chapa Pay)</h3>
          <button className="modal-close" onClick={onClose}>✕</button>
        </div>

        <div style={{background:'linear-gradient(135deg, #004d00, #006400)', color:'white', padding:18, borderRadius:12, marginBottom:16}}>
          <div style={{fontSize:'0.75rem', opacity:0.85, fontWeight:700}}>AVAILABLE GETSE TOKENS (1 ETB = 1 TOKEN)</div>
          <div style={{fontSize:'2rem', fontWeight:900, marginTop:4}}>
            {parseFloat(wallet.token_balance || 0).toFixed(2)} <span style={{fontSize:'1rem', color:'#FFD700'}}>Tokens</span>
          </div>
          <div style={{fontSize:'0.75rem', opacity:0.8, marginTop:4}}>Gateway: {wallet.gateway_mode}</div>
        </div>

        {statusMsg && <div className="alert alert-success" style={{marginBottom:12}}>{statusMsg}</div>}
        {error && <div className="alert alert-error" style={{marginBottom:12}}>{error}</div>}

        {!pendingDeposit ? (
          <form onSubmit={startDeposit}>
            <div style={{display:'flex', gap:6, flexWrap:'wrap', marginBottom:10}}>
              {[50, 100, 250, 500, 1000].map(v => (
                <button
                  key={v}
                  type="button"
                  onClick={() => setAmount(String(v))}
                  className={`btn btn-sm ${amount === String(v) ? 'btn-primary' : 'btn-outline'}`}
                >
                  {v} ETB
                </button>
              ))}
            </div>
            <div className="form-group">
              <label className="form-label">Deposit Birr (1 ETB = 1 GETSE Token)</label>
              <input className="form-input" type="number" min="1" step="1" value={amount} onChange={e => setAmount(e.target.value)} required />
            </div>
            <div className="form-group">
              <label className="form-label">Payment Channel</label>
              <div style={{display:'grid', gridTemplateColumns:'1fr 1fr', gap:8}}>
                <button type="button" onClick={() => { setProvider('TELEBIRR'); setIdentifier('0911223344') }} className={`payment-option ${provider === 'TELEBIRR' ? 'selected' : ''}`}>
                  <span>📱</span><span>Telebirr</span>
                </button>
                <button type="button" onClick={() => { setProvider('CBE BIRR'); setIdentifier('1000123456789') }} className={`payment-option ${provider === 'CBE BIRR' ? 'selected' : ''}`}>
                  <span>🏦</span><span>CBE Birr</span>
                </button>
              </div>
            </div>
            <div className="form-group">
              <label className="form-label">{provider === 'TELEBIRR' ? 'Telebirr Phone' : 'CBE Birr Account'}</label>
              <input className="form-input" value={identifier} onChange={e => setIdentifier(e.target.value)} required />
            </div>
            <button className="btn btn-primary" style={{width:'100%', justifyContent:'center'}} disabled={loading}>
              {loading ? 'Connecting to Chapa...' : `⚡ Deposit ${amount || 0} ETB via Chapa`}
            </button>
          </form>
        ) : (
          <div style={{background:'#f0fdf4', border:'1.5px solid #16a34a', borderRadius:12, padding:16}}>
            <div style={{fontWeight:800, color:'#14532d', marginBottom:6}}>Chapa Checkout Ready ({pendingDeposit.mode})</div>
            <div style={{fontSize:'0.85rem', color:'#374151', marginBottom:10}}>
              Deposit <strong>{pendingDeposit.amount} ETB</strong> (+{pendingDeposit.tokens} GETSE Tokens) via <strong>{pendingDeposit.provider}</strong>.<br />
              Ref: <code>{pendingDeposit.tx_ref}</code>
            </div>
            {pendingDeposit.chapa_notice && (
              <div style={{fontSize:'0.78rem', color:'#92400e', background:'#fef3c7', padding:'6px 10px', borderRadius:6, marginBottom:10}}>
                {pendingDeposit.chapa_notice}
              </div>
            )}
            {pendingDeposit.checkout_url && (
              <a
                href={pendingDeposit.checkout_url}
                target="_blank"
                rel="noreferrer"
                className={`btn ${pendingDeposit.mode === 'CHAPA_SANDBOX' ? 'btn-primary' : 'btn-outline btn-sm'}`}
                style={{width:'100%', justifyContent:'center', marginBottom:8}}
              >
                🌐 Open Chapa Hosted Checkout ↗
              </a>
            )}
            <div style={{display:'flex', gap:8, flexWrap:'wrap'}}>
              {pendingDeposit.mode !== 'CHAPA_SANDBOX' && (
                <button type="button" className="btn btn-primary btn-sm" style={{flex:1, justifyContent:'center'}} disabled={loading} onClick={() => verifyDeposit(true)}>
                  ✓ Approve Chapa Test Mode
                </button>
              )}
              <button
                type="button"
                className={`btn ${pendingDeposit.mode === 'CHAPA_SANDBOX' ? 'btn-outline' : 'btn-outline btn-sm'}`}
                style={pendingDeposit.mode === 'CHAPA_SANDBOX' ? {width:'100%', justifyContent:'center'} : undefined}
                disabled={loading}
                onClick={() => verifyDeposit(false)}
              >
                {pendingDeposit.mode === 'CHAPA_SANDBOX' ? 'I Paid on Chapa — Verify Deposit' : 'Verify with Chapa'}
              </button>
            </div>
          </div>
        )}

        {wallet.transactions?.length > 0 && (
          <div style={{marginTop:18}}>
            <div style={{fontWeight:700, fontSize:'0.88rem', marginBottom:8, color:'var(--primary)'}}>Recent Token Activity</div>
            <div style={{maxHeight:160, overflowY:'auto', display:'flex', flexDirection:'column', gap:6}}>
              {wallet.transactions.slice(0, 8).map(tx => (
                <div key={tx.id} style={{display:'flex', justifyContent:'space-between', fontSize:'0.8rem', padding:'6px 10px', background:'#f8fafc', borderRadius:8}}>
                  <span>{tx.tx_type === 'DEPOSIT' ? `⬇️ Deposit (${tx.provider})` : `📖 ${tx.book_title || 'Book Purchase'}`}</span>
                  <strong style={{color: tx.tx_type === 'DEPOSIT' ? '#16a34a' : '#dc2626'}}>
                    {tx.tx_type === 'DEPOSIT' ? '+' : '-'}{parseFloat(tx.tokens || 0).toFixed(0)} Tokens
                  </strong>
                </div>
              ))}
            </div>
          </div>
        )}
      </div>
    </div>
  )
}

// ─── Payment Modal (GETSE Tokens + Chapa Deposit Top-up) ──────────────────────
function PaymentModal({ book, onClose, onSuccess }) {
  const [provider, setProvider] = useState('TELEBIRR')
  const [identifier, setIdentifier] = useState('0911223344')
  const [walletBalance, setWalletBalance] = useState(0)
  const [pendingTxRef, setPendingTxRef] = useState(null)
  const [pendingMode, setPendingMode] = useState('CHAPA_TEST')
  const [checkoutUrl, setCheckoutUrl] = useState(null)
  const [chapaNotice, setChapaNotice] = useState('')
  const [step, setStep] = useState('loading') // loading | ready | pending_chapa | processing | done
  const [error, setError] = useState('')
  const { lang } = useLang()

  const priceTokens = parseFloat(book.price || 0)

  const refreshBalance = async () => {
    try {
      const w = await walletApi.getWallet()
      setWalletBalance(parseFloat(w.token_balance || 0))
    } catch {}
    setStep('ready')
  }

  useEffect(() => { refreshBalance() }, [])

  const hasEnough = walletBalance >= priceTokens
  const shortfall = Math.max(0, Math.ceil(priceTokens - walletBalance))

  const handlePayWithTokens = async () => {
    setError('')
    setStep('processing')
    try {
      await walletApi.purchaseWithTokens(book.id)
      setStep('done')
      setTimeout(() => { onSuccess(); onClose() }, 1800)
    } catch (err) {
      setError(err.response?.data?.message || 'Token purchase failed.')
      setStep('ready')
    }
  }

  const handleDepositShortfall = async (e) => {
    e.preventDefault()
    setError('')
    setStep('processing')
    try {
      const res = await walletApi.initiateDeposit(shortfall > 0 ? shortfall : priceTokens, provider, identifier)
      setPendingTxRef(res.tx_ref)
      setPendingMode(res.mode || 'CHAPA_TEST')
      setCheckoutUrl(res.checkout_url || null)
      setChapaNotice(res.chapa_notice || '')
      setStep('pending_chapa')
    } catch (err) {
      setError(err.response?.data?.message || 'Could not initiate Chapa deposit.')
      setStep('ready')
    }
  }

  const handleVerifyChapaAndBuy = async (testApprove) => {
    setError('')
    setStep('processing')
    try {
      await walletApi.verifyDeposit(pendingTxRef, testApprove)
      await walletApi.purchaseWithTokens(book.id)
      setStep('done')
      setTimeout(() => { onSuccess(); onClose() }, 1800)
    } catch (err) {
      setError(err.response?.data?.message || 'Verification failed.')
      setStep('pending_chapa')
    }
  }

  return (
    <div className="modal-overlay" onClick={onClose}>
      <div className="modal-card" onClick={e => e.stopPropagation()}>
        <div className="modal-header">
          <h3>🪙 {t(lang, 'purchase_book')}</h3>
          <button className="modal-close" onClick={onClose}>✕</button>
        </div>

        <div style={{marginBottom:14}}>
          <strong style={{color:'var(--primary)', fontSize:'1.05rem'}}>{book.title}</strong>
          <div style={{fontSize:'0.82rem', color:'var(--text-muted)', marginTop:3}}>
            by <strong>{book.author_name || 'Author'}</strong>
            {book.published_at && <> · 📅 Published {new Date(book.published_at).toLocaleDateString()}</>}
          </div>
          <div style={{display:'flex', gap:10, flexWrap:'wrap', marginTop:6, fontSize:'0.78rem'}}>
            <span style={{background:'#fef3c7', color:'#92400e', padding:'2px 8px', borderRadius:999, fontWeight:700}}>
              ⭐ {parseFloat(book.avg_rating || 0).toFixed(1)} ({book.review_count || 0} reviews)
            </span>
            <span style={{background:'#ecfdf5', color:'#065f46', padding:'2px 8px', borderRadius:999, fontWeight:700}}>
              📦 {parseInt(book.total_purchases || 0, 10)} copies sold
            </span>
          </div>
          {book.description && (
            <p style={{fontSize:'0.8rem', color:'#475569', marginTop:8, marginBottom:0, lineHeight:1.45, maxHeight:72, overflowY:'auto', background:'#f8fafc', padding:'8px 10px', borderRadius:8, border:'1px solid #e2e8f0'}}>
              {book.description}
            </p>
          )}
          <div style={{fontSize:'1.35rem',fontWeight:800,color:'var(--accent)',marginTop:8}}>
            {priceTokens <= 0 ? (
              <span style={{color:'#16a34a'}}>🎁 FREE (0 Tokens)</span>
            ) : (
              <>
                {priceTokens.toFixed(0)} GETSE Tokens <span style={{fontSize:'0.85rem', color:'var(--text-muted)', fontWeight:600}}>({priceTokens.toFixed(0)} ETB)</span>
              </>
            )}
          </div>
          <div style={{marginTop:8, padding:'8px 12px', borderRadius:8, background: hasEnough ? '#f0fdf4' : '#fef3c7', fontSize:'0.84rem', fontWeight:600, color: hasEnough ? '#166534' : '#92400e'}}>
            Wallet Balance: {walletBalance.toFixed(2)} Tokens {hasEnough ? '✓ Sufficient' : `(Need ${shortfall} more Tokens)`}
          </div>
        </div>

        {error && <div className="alert alert-error" style={{marginBottom:12}}>{error}</div>}

        {step === 'ready' && hasEnough && (
          <button type="button" onClick={handlePayWithTokens} className="btn btn-primary" style={{width:'100%',justifyContent:'center',padding:'14px'}}>
            🪙 Pay {priceTokens.toFixed(0)} GETSE Tokens Now
          </button>
        )}

        {step === 'ready' && !hasEnough && (
          <form onSubmit={handleDepositShortfall}>
            <div className="form-group">
              <label className="form-label">Deposit {shortfall} ETB via Chapa (1 ETB = 1 Token)</label>
              <div style={{display:'grid',gridTemplateColumns:'1fr 1fr',gap:10,marginBottom:4}}>
                <button type="button" onClick={() => { setProvider('TELEBIRR'); setIdentifier('0911223344') }} className={`payment-option ${provider === 'TELEBIRR' ? 'selected' : ''}`}>
                  <span style={{fontSize:'1.4rem'}}>📱</span><span>Telebirr</span>
                </button>
                <button type="button" onClick={() => { setProvider('CBE BIRR'); setIdentifier('1000123456789') }} className={`payment-option ${provider === 'CBE BIRR' ? 'selected' : ''}`}>
                  <span style={{fontSize:'1.4rem'}}>🏦</span><span>CBE Birr</span>
                </button>
              </div>
            </div>
            <div className="form-group">
              <label className="form-label">{provider === 'TELEBIRR' ? t(lang, 'phone_number') : 'CBE Account'}</label>
              <input className="form-input" value={identifier} onChange={e => setIdentifier(e.target.value)} required />
            </div>
            <button className="btn btn-primary" style={{width:'100%',justifyContent:'center',padding:'14px'}}>
              ⚡ Deposit {shortfall} ETB via Chapa &amp; Purchase
            </button>
          </form>
        )}

        {step === 'pending_chapa' && (
          <div style={{display:'flex', flexDirection:'column', gap:10}}>
            <div style={{fontSize:'0.85rem', color:'#14532d', background:'#f0fdf4', padding:12, borderRadius:8}}>
              Chapa Checkout Reference: <code>{pendingTxRef}</code>
            </div>
            {chapaNotice && (
              <div style={{fontSize:'0.78rem', color:'#92400e', background:'#fef3c7', padding:'6px 10px', borderRadius:6}}>
                {chapaNotice}
              </div>
            )}
            {checkoutUrl && (
              <a
                href={checkoutUrl}
                target="_blank"
                rel="noreferrer"
                className={`btn ${pendingMode === 'CHAPA_SANDBOX' ? 'btn-primary' : 'btn-outline btn-sm'}`}
                style={{width:'100%', justifyContent:'center'}}
              >
                🌐 Open Chapa Hosted Checkout ↗
              </a>
            )}
            {pendingMode !== 'CHAPA_SANDBOX' && (
              <button type="button" className="btn btn-primary" style={{width:'100%', justifyContent:'center'}} onClick={() => handleVerifyChapaAndBuy(true)}>
                ✓ Approve Chapa Test Mode &amp; Complete Purchase
              </button>
            )}
            <button type="button" className="btn btn-outline btn-sm" style={{width:'100%', justifyContent:'center'}} onClick={() => handleVerifyChapaAndBuy(false)}>
              I Paid on Chapa — Verify &amp; Buy
            </button>
          </div>
        )}

        {(step === 'processing' || step === 'loading') && (
          <div style={{textAlign:'center',padding:'32px 0'}}>
            <div className="spinner" style={{margin:'0 auto 16px'}}/>
            <p style={{color:'var(--text-muted)'}}>{t(lang, 'processing')}</p>
          </div>
        )}

        {step === 'done' && (
          <div style={{textAlign:'center',padding:'32px 0'}}>
            <div style={{fontSize:'3rem',marginBottom:12}}>✅</div>
            <h4 style={{color:'var(--success)',marginBottom:8}}>{t(lang, 'payment_success')}</h4>
            <p style={{color:'var(--text-muted)',fontSize:'0.9rem'}}>“{book.title}” has been added to your library!</p>
          </div>
        )}
      </div>
    </div>
  )
}

// ─── Book Details, Reviews & Reporting Modal ─────────────────────────────────
function BookDetailModal({ book, owned, user, onClose, onBuy, onClaimSuccess }) {
  const { lang } = useLang()
  const [reviews, setReviews] = useState([])
  const [summary, setSummary] = useState({ avg_rating: book.avg_rating || 0, review_count: book.review_count || 0 })
  const [loadingReviews, setLoadingReviews] = useState(true)
  const [userRating, setUserRating] = useState(5)
  const [userComment, setUserComment] = useState('')
  const [submittingReview, setSubmittingReview] = useState(false)
  const [reviewMsg, setReviewMsg] = useState('')
  const [claimingFree, setClaimingFree] = useState(false)

  // Report Copyright state
  const [showReport, setShowReport] = useState(false)
  const [showAuthorModal, setShowAuthorModal] = useState(false)
  const [reportReason, setReportReason] = useState('Plagiarism / Stolen Content')
  const [reportDesc, setReportDesc] = useState('')
  const [submittingReport, setSubmittingReport] = useState(false)
  const [reportMsg, setReportMsg] = useState('')

  const handleClaimFree = async () => {
    if (!user) return
    setClaimingFree(true)
    try {
      await purchasesApi.purchase(book.id)
      if (onClaimSuccess) await onClaimSuccess()
    } catch (err) {
      alert(err.response?.data?.message || 'Could not add free book to library')
    } finally {
      setClaimingFree(false)
    }
  }

  useEffect(() => {
    booksApi.getReviews(book.id)
      .then(data => {
        setReviews(data.reviews || [])
        setSummary(data.summary || { avg_rating: 0, review_count: 0 })
      })
      .catch(() => {})
      .finally(() => setLoadingReviews(false))
  }, [book.id])

  const handleReviewSubmit = async (e) => {
    e.preventDefault()
    if (!userComment.trim()) return
    setSubmittingReview(true)
    setReviewMsg('')
    try {
      await booksApi.addReview(book.id, userRating, userComment.trim())
      setReviewMsg('✅ Review submitted successfully!')
      setUserComment('')
      const updated = await booksApi.getReviews(book.id)
      setReviews(updated.reviews || [])
      setSummary(updated.summary || { avg_rating: 0, review_count: 0 })
    } catch (err) {
      setReviewMsg('❌ ' + (err.response?.data?.message || 'Failed to submit review'))
    } finally {
      setSubmittingReview(false)
    }
  }

  const handleReportSubmit = async (e) => {
    e.preventDefault()
    setSubmittingReport(true)
    setReportMsg('')
    try {
      await booksApi.reportCopyright(book.id, reportReason, reportDesc.trim())
      setReportMsg('✅ Copyright report submitted to administration for review.')
      setReportDesc('')
      setTimeout(() => setShowReport(false), 2500)
    } catch (err) {
      setReportMsg('❌ ' + (err.response?.data?.message || 'Failed to submit report'))
    } finally {
      setSubmittingReport(false)
    }
  }

  return (
    <div className="modal-overlay" onClick={onClose}>
      <div className="modal-card modal-card-wide" onClick={e => e.stopPropagation()}>
        {/* Header */}
        <div style={{display:'flex', justifyContent:'space-between', alignItems:'flex-start', gap:12, marginBottom: 16}}>
          <div>
            <h2 style={{margin:0, fontSize:'1.35rem', color:'var(--primary)'}}>{book.title}</h2>
            <div style={{fontSize:'0.88rem', color:'var(--text-muted)', marginTop:2}}>
              by{' '}
              <button
                type="button"
                onClick={() => setShowAuthorModal(true)}
                style={{
                  background:'none', border:'none', padding:0, cursor:'pointer',
                  color:'var(--primary)', fontWeight:700, textDecoration:'underline', fontSize:'inherit',
                }}
              >
                {book.author_name}
              </button>
              {book.author_fayda_verified && (
                <span style={{marginLeft:6, fontSize:'0.72rem', fontWeight:700, color:'#0f766e', background:'#ccfbf1', padding:'2px 8px', borderRadius:999}}>
                  🪪 Fayda Verified Author
                </span>
              )}
              {' '}· {book.language} {book.genre ? `· ${book.genre}` : ''}
              {book.published_at && <> · 📅 Published {new Date(book.published_at).toLocaleDateString()}</>}
            </div>
            <div style={{display:'flex', gap:10, flexWrap:'wrap', marginTop:8, fontSize:'0.78rem'}}>
              <span style={{background:'#fef3c7', color:'#92400e', padding:'3px 10px', borderRadius:999, fontWeight:700}}>
                ⭐ {parseFloat(summary.avg_rating || book.avg_rating || 0).toFixed(1)} ({summary.review_count || book.review_count || 0} ratings)
              </span>
              <span style={{background:'#ecfdf5', color:'#065f46', padding:'3px 10px', borderRadius:999, fontWeight:700}}>
                📦 {parseInt(book.total_purchases || 0, 10)} copies sold
              </span>
            </div>
          </div>
          <button className="btn btn-outline btn-sm" onClick={onClose} style={{padding:'4px 8px'}}>✕</button>
        </div>

        {/* Book Info Summary */}
        <div style={{display:'flex', gap:16, marginBottom: 20, flexWrap:'wrap'}}>
          {book.cover_image_url ? (
            <img src={book.cover_image_url} alt={book.title} style={{width: 100, height: 140, objectFit:'cover', borderRadius: 8, boxShadow:'0 4px 10px rgba(0,0,0,0.1)'}} />
          ) : (
            <div style={{width: 100, height: 140, background:'#e2e8f0', borderRadius: 8, display:'flex', alignItems:'center', justifyContent:'center', fontSize:'3rem'}}>{book.book_type === 'AUDIOBOOK' ? '🎧' : '📖'}</div>
          )}
          <div style={{flex: 1, minWidth: 200}}>
            <div style={{display:'flex', alignItems:'center', gap: 8, marginBottom: 8, flexWrap:'wrap'}}>
              {book.is_free ? (
                <span className="book-price" style={{fontSize:'1.3rem', color:'#16a34a', fontWeight:800}}>🎁 FREE</span>
              ) : (
                <span className="book-price" style={{fontSize:'1.3rem'}}>{book.price} ETB</span>
              )}
              {book.is_government_book && (
                <span style={{fontSize:'0.75rem', fontWeight:700, color:'#1e40af', background:'#dbeafe', padding:'3px 8px', borderRadius:999}}>
                  {t(lang, 'gov_book_badge')}{book.gov_institution ? ` · ${book.gov_institution}` : ''}
                </span>
              )}
              {!book.is_government_book && book.eipa_status === 'EIPA_VERIFIED' && (
                <span style={{fontSize:'0.75rem', fontWeight:700, color:'#0284c7', background:'#e0f2fe', padding:'3px 8px', borderRadius:999}}>
                  🛡️ EIPA Verified
                </span>
              )}
              {book.book_type === 'AUDIOBOOK' && (
                <span style={{fontSize:'0.75rem', fontWeight:700, color:'#7e22ce', background:'#f3e8ff', padding:'3px 8px', borderRadius:999}}>🎧 Audiobook</span>
              )}
              {book.book_type === 'BOTH' && (
                <span style={{fontSize:'0.75rem', fontWeight:700, color:'#5b21b6', background:'#ede9fe', padding:'3px 8px', borderRadius:999}}>📖🎧 eBook + Audio</span>
              )}
            </div>

            <p style={{fontSize:'0.88rem', color:'var(--text-muted)', lineHeight:1.5, marginBottom: 12}}>
              {book.description || 'No description provided.'}
            </p>

            <div style={{display:'flex', gap: 10, flexWrap:'wrap', alignItems:'center'}}>
              {book.is_free ? (
                user && !owned ? (
                  <button className="btn btn-primary btn-sm" style={{background:'#16a34a', borderColor:'#16a34a'}} disabled={claimingFree} onClick={handleClaimFree}>
                    {claimingFree ? 'Adding...' : '🎁 Get Free Book'}
                  </button>
                ) : (
                  <a href={book.file_url} target="_blank" rel="noreferrer">
                    <button className="btn btn-primary btn-sm" style={{background:'#16a34a', borderColor:'#16a34a'}}>
                      📖 Read Free Now
                    </button>
                  </a>
                )
              ) : user ? (
                owned ? (
                  <span className="btn btn-success btn-sm" style={{pointerEvents:'none'}}>✓ Owned in Library</span>
                ) : (
                  <button className="btn btn-primary btn-sm" onClick={() => { onClose(); onBuy(book); }}>
                    💳 Purchase Book ({book.price} ETB)
                  </button>
                )
              ) : (
                <Link to="/login"><button className="btn btn-outline btn-sm">Log in to Purchase</button></Link>
              )}

              {user && owned ? (
                <button
                  className="btn btn-outline btn-sm"
                  style={{color:'#dc2626', borderColor:'#fca5a5'}}
                  onClick={() => setShowReport(v => !v)}
                >
                  🛡️ Report Book
                </button>
              ) : (
                <span style={{fontSize:'0.78rem', color:'var(--text-muted)'}}>
                  🔒 Purchase this book to unlock rating &amp; reporting
                </span>
              )}
            </div>

            {/* Audio Player — shown when user owns audiobook or book is free audiobook */}
            {book.audio_url && (book.is_free || owned) && (
              <div
                style={{marginTop:16, background:'#f5f3ff', borderRadius:10, padding:14, border:'2px solid #c084fc'}}
                onContextMenu={e => { if (!book.is_free && parseFloat(book.price || 0) > 0) e.preventDefault() }}
              >
                <div style={{fontWeight:700, color:'#7e22ce', marginBottom:8, fontSize:'0.9rem'}}>
                  🎧 Listen to Audiobook {(!book.is_free && parseFloat(book.price || 0) > 0) && '· 🔒 Stream Only'}
                </div>
                <audio
                  controls
                  controlsList={(!book.is_free && parseFloat(book.price || 0) > 0) ? 'nodownload noplaybackrate' : undefined}
                  onContextMenu={e => { if (!book.is_free && parseFloat(book.price || 0) > 0) e.preventDefault() }}
                  src={book.audio_url}
                  style={{width:'100%', borderRadius:6}}
                >
                  Your browser does not support the audio element.
                </audio>
              </div>
            )}
          </div>
        </div>

        {/* ─── Copyright Reporting Dropdown Form (Purchased users only) ─── */}
        {showReport && user && owned && (
          <div style={{background:'#fef2f2', border:'1px solid #fecaca', borderRadius: 10, padding: 16, marginBottom: 20}}>
            <div style={{fontWeight: 700, color:'#991b1b', fontSize:'0.95rem', marginBottom: 6}}>
              🛡️ Report Intellectual Property / Copyright Infringement
            </div>
            <p style={{fontSize:'0.82rem', color:'#7f1d1d', marginBottom: 12}}>
              If this book infringes upon copyright, unauthorized translation, or stolen content, let our administrators know.
            </p>

            {reportMsg && (
              <div style={{padding:'8px 12px', background:'white', borderRadius:6, marginBottom:10, fontSize:'0.85rem', fontWeight:600}}>
                {reportMsg}
              </div>
            )}

            {user ? (
              <form onSubmit={handleReportSubmit} style={{display:'flex', flexDirection:'column', gap: 10}}>
                <div>
                  <label style={{fontSize:'0.82rem', fontWeight:600, display:'block', marginBottom:4}}>Infringement Reason:</label>
                  <select
                    className="form-input"
                    value={reportReason}
                    onChange={e => setReportReason(e.target.value)}
                    style={{fontSize:'0.85rem'}}
                  >
                    <option value="Plagiarism / Stolen Content">Plagiarism / Stolen Content</option>
                    <option value="Unauthorized Distribution">Unauthorized Distribution</option>
                    <option value="Invalid / Stolen EIPA Certificate">Invalid / Stolen EIPA Certificate</option>
                    <option value="Other Infringement">Other Infringement</option>
                  </select>
                </div>
                <div>
                  <label style={{fontSize:'0.82rem', fontWeight:600, display:'block', marginBottom:4}}>Details & Evidence (optional):</label>
                  <textarea
                    className="form-input"
                    rows={2}
                    placeholder="Provide details or original book source link..."
                    value={reportDesc}
                    onChange={e => setReportDesc(e.target.value)}
                    style={{fontSize:'0.85rem'}}
                  />
                </div>
                <div style={{display:'flex', gap: 8, justifyContent:'flex-end'}}>
                  <button type="button" className="btn btn-outline btn-sm" onClick={() => setShowReport(false)}>Cancel</button>
                  <button type="submit" className="btn btn-danger btn-sm" disabled={submittingReport}>
                    {submittingReport ? 'Submitting...' : 'Submit Copyright Report'}
                  </button>
                </div>
              </form>
            ) : (
              <div style={{fontSize:'0.85rem', color:'#991b1b'}}>
                Please <Link to="/login" style={{color:'#991b1b', fontWeight:700, textDecoration:'underline'}}>log in</Link> to submit a verified copyright report.
              </div>
            )}
          </div>
        )}

        {/* ─── Ratings & Reviews Section ─── */}
        <div style={{borderTop:'1px solid var(--border)', paddingTop: 16}}>
          <div style={{display:'flex', justifyContent:'space-between', alignItems:'center', marginBottom: 16}}>
            <h3 style={{margin:0, fontSize:'1.1rem', color:'var(--primary)'}}>
              ⭐ Ratings & Reader Comments
            </h3>
            <div style={{display:'flex', alignItems:'center', gap: 6, background:'#fef3c7', padding:'4px 12px', borderRadius: 20}}>
              <span style={{color:'#f59e0b', fontSize:'1rem'}}>★</span>
              <strong style={{color:'#92400e', fontSize:'0.95rem'}}>{parseFloat(summary.avg_rating || 0).toFixed(1)}</strong>
              <span style={{color:'#b45309', fontSize:'0.75rem'}}>({summary.review_count || reviews.length} reviews)</span>
            </div>
          </div>

          {/* Leave a Review Box (Purchased users only) */}
          {user && owned ? (
            <form onSubmit={handleReviewSubmit} style={{background:'#f8fafc', padding: 14, borderRadius: 10, border:'1px solid #e2e8f0', marginBottom: 20}}>
              <div style={{fontWeight:600, fontSize:'0.88rem', marginBottom: 8}}>Leave your rating & comment:</div>

              {reviewMsg && (
                <div style={{fontSize:'0.82rem', marginBottom: 8, color: reviewMsg.startsWith('✅') ? '#16a34a' : '#dc2626', fontWeight:600}}>
                  {reviewMsg}
                </div>
              )}

              <div style={{display:'flex', alignItems:'center', gap: 6, marginBottom: 10}}>
                <span style={{fontSize:'0.82rem', color:'var(--text-muted)'}}>Rating:</span>
                {[1, 2, 3, 4, 5].map(star => (
                  <button
                    key={star}
                    type="button"
                    onClick={() => setUserRating(star)}
                    style={{
                      background:'none', border:'none', cursor:'pointer', fontSize:'1.3rem',
                      color: star <= userRating ? '#f59e0b' : '#d1d5db', padding: 0
                    }}
                  >
                    ★
                  </button>
                ))}
                <span style={{fontSize:'0.82rem', fontWeight:700, marginLeft: 4}}>{userRating} / 5</span>
              </div>

              <textarea
                className="form-input"
                rows={2}
                placeholder="Share your thoughts on this book..."
                value={userComment}
                onChange={e => setUserComment(e.target.value)}
                style={{fontSize:'0.85rem', marginBottom: 8}}
                required
              />

              <button type="submit" className="btn btn-primary btn-sm" disabled={submittingReview}>
                {submittingReview ? 'Submitting...' : 'Post Comment'}
              </button>
            </form>
          ) : (
            <div style={{background:'#f8fafc', padding: 12, borderRadius: 8, border:'1px solid #e2e8f0', fontSize:'0.85rem', color:'var(--text-muted)', marginBottom: 16}}>
              {!user ? (
                <>
                  <Link to="/login" style={{color:'var(--primary)', fontWeight:600}}>Log in</Link> and purchase this book to rate, write a review, or report an issue.
                </>
              ) : (
                <>🔒 Rating, reviewing, and reporting are available only after purchasing this book.</>
              )}
            </div>
          )}

          {/* Reviews List */}
          {loadingReviews ? (
            <div style={{textAlign:'center', padding: 20, color:'var(--text-muted)'}}>Loading reviews...</div>
          ) : reviews.length === 0 ? (
            <div style={{textAlign:'center', padding: 24, color:'var(--text-muted)', fontSize:'0.88rem'}}>
              No comments yet. Be the first to review this book!
            </div>
          ) : (
            <div style={{display:'flex', flexDirection:'column', gap: 12}}>
              {reviews.map(rev => (
                <div key={rev.id} style={{background:'rgba(0,0,0,0.02)', border:'1px solid var(--border)', borderRadius: 8, padding: 12}}>
                  <div style={{display:'flex', justifyContent:'space-between', alignItems:'center', marginBottom: 4}}>
                    <div style={{display:'flex', alignItems:'center', gap: 6}}>
                      <strong style={{fontSize:'0.88rem'}}>{rev.reader_name}</strong>
                      <span style={{color:'#f59e0b', fontSize:'0.85rem'}}>
                        {'★'.repeat(rev.rating)}{'☆'.repeat(5 - rev.rating)}
                      </span>
                    </div>
                    <span style={{fontSize:'0.75rem', color:'var(--text-muted)'}}>
                      {rev.created_at ? new Date(rev.created_at).toLocaleDateString() : ''}
                    </span>
                  </div>

                  <p style={{margin:'4px 0', fontSize:'0.85rem', color:'#334155'}}>{rev.comment}</p>

                  {/* Author Reply if present */}
                  {rev.reply && (
                    <div style={{marginTop: 8, background:'#f0fdf4', borderLeft:'3px solid #16a34a', padding:'6px 10px', borderRadius:'0 6px 6px 0'}}>
                      <div style={{fontSize:'0.75rem', fontWeight:700, color:'#166534'}}>
                        ✍️ Author Response:
                      </div>
                      <div style={{fontSize:'0.82rem', color:'#14532d', marginTop: 2}}>
                        {rev.reply}
                      </div>
                    </div>
                  )}
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
      {showAuthorModal && (
        <AuthorPublicModal
          authorId={book.author_id}
          fallbackAuthor={{
            id: book.author_id,
            username: book.author_name,
            avatar_url: book.author_avatar_url,
            bio: book.author_bio,
            fayda_verified: book.author_fayda_verified,
          }}
          onClose={() => setShowAuthorModal(false)}
        />
      )}
    </div>
  )
}

// ─── Public Author Bio & Profile Modal ───────────────────────────────────────
function AuthorPublicModal({ authorId, fallbackAuthor, onClose }) {
  const [author, setAuthor] = useState(fallbackAuthor || null)
  const [loading, setLoading] = useState(Boolean(authorId))
  const [error, setError] = useState('')

  useEffect(() => {
    if (!authorId) return
    setLoading(true)
    authorApi.getPublicProfile(authorId)
      .then(data => setAuthor(data))
      .catch(() => {
        if (!fallbackAuthor) setError('Could not load author profile.')
      })
      .finally(() => setLoading(false))
  }, [authorId])

  const displayName = author?.username || fallbackAuthor?.username || 'Author'
  const initials = displayName[0]?.toUpperCase() || 'A'
  const avatarUrl = author?.avatar_url || fallbackAuthor?.avatar_url || ''
  const bio = author?.bio || fallbackAuthor?.bio || ''
  const publishedBooks = Array.isArray(author?.books) ? author.books : []

  return (
    <div className="modal-overlay" onClick={onClose} style={{ zIndex: 1100 }}>
      <div className="modal-card" onClick={e => e.stopPropagation()} style={{ maxWidth: 520 }}>
        <div className="modal-header">
          <h3>✍️ Author Profile</h3>
          <button type="button" className="modal-close" onClick={onClose}>✕</button>
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: 16, marginBottom: 18, flexWrap: 'wrap' }}>
          <div style={{
            width: 80, height: 80, borderRadius: '50%', overflow: 'hidden',
            background: 'var(--primary)', color: '#fff', display: 'flex',
            alignItems: 'center', justifyContent: 'center', fontSize: '2rem',
            fontWeight: 800, border: '3px solid var(--border)', flexShrink: 0,
          }}>
            {avatarUrl ? (
              <img
                src={avatarUrl}
                alt={displayName}
                style={{ width: '100%', height: '100%', objectFit: 'cover' }}
                onError={e => { e.target.style.display = 'none' }}
              />
            ) : initials}
          </div>
          <div style={{ flex: 1, minWidth: 160 }}>
            <div style={{ fontSize: '1.25rem', fontWeight: 800, color: 'var(--primary)' }}>
              {displayName}
            </div>
            <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', marginTop: 6 }}>
              <span className="badge badge-green">AUTHOR</span>
              {author?.fayda_verified && (
                <span className="badge" style={{ background: '#ccfbf1', color: '#0f766e' }}>
                  🪪 Fayda Verified
                </span>
              )}
              {typeof author?.total_books === 'number' && (
                <span className="badge badge-blue">
                  📚 {author.total_books} {author.total_books === 1 ? 'Book' : 'Books'}
                </span>
              )}
            </div>
          </div>
        </div>

        {loading && !author && (
          <div className="loading" style={{ padding: 24 }}><div className="spinner" /></div>
        )}
        {error && <div className="alert alert-error">{error}</div>}

        <div style={{
          background: 'var(--bg)', border: '1px solid var(--border)',
          borderRadius: 12, padding: 16, marginBottom: 16,
        }}>
          <div style={{ fontSize: '0.78rem', fontWeight: 700, color: 'var(--text-muted)', marginBottom: 6, textTransform: 'uppercase' }}>
            Biography
          </div>
          <p style={{ margin: 0, fontSize: '0.92rem', lineHeight: 1.6, whiteSpace: 'pre-wrap' }}>
            {bio ? bio : 'This author has not added a biography yet.'}
          </p>
        </div>

        {publishedBooks.length > 0 && (
          <div>
            <div style={{ fontSize: '0.82rem', fontWeight: 700, color: 'var(--primary)', marginBottom: 8 }}>
              Published Books ({publishedBooks.length})
            </div>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 8, maxHeight: 200, overflowY: 'auto' }}>
              {publishedBooks.map(bk => (
                <div
                  key={bk.id}
                  style={{
                    display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 10,
                    padding: '8px 12px', borderRadius: 10, background: 'var(--bg)', border: '1px solid var(--border)',
                  }}
                >
                  <div style={{ minWidth: 0 }}>
                    <div style={{ fontWeight: 700, fontSize: '0.88rem', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                      {bk.title}
                    </div>
                    <div style={{ fontSize: '0.75rem', color: 'var(--text-muted)' }}>
                      {bk.language}{bk.genre ? ` · ${bk.genre}` : ''} · ⭐ {parseFloat(bk.avg_rating || 0).toFixed(1)}
                    </div>
                  </div>
                  <div style={{ fontWeight: 700, fontSize: '0.82rem', color: bk.is_free ? '#16a34a' : 'var(--primary)', whiteSpace: 'nowrap' }}>
                    {bk.is_free ? 'FREE' : `${bk.price} ETB`}
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}
      </div>
    </div>
  )
}

// ─── Catalog Page ─────────────────────────────────────────────────────────────
function CatalogPage() {
  const { user } = useAuthCtx()
  const { lang } = useLang()
  const [books, setBooks] = useState([])
  const [loading, setLoading] = useState(true)
  const [search, setSearch] = useState('')
  const [language, setLanguage] = useState('')
  const [bookTypeFilter, setBookTypeFilter] = useState('ALL') // ALL | EBOOK | AUDIOBOOK | FREE
  const [selectedBook, setSelectedBook] = useState(null)
  const [detailBook, setDetailBook] = useState(null)
  const [selectedAuthor, setSelectedAuthor] = useState(null)
  const [libraryIds, setLibraryIds] = useState(new Set())

  const loadBooks = async () => {
    setLoading(true)
    try {
      const params = { search: search || undefined, language: language || undefined }
      if (bookTypeFilter === 'FREE') params.is_free = 'true'
      else if (bookTypeFilter === 'GOV') params.is_government = 'true'
      else if (bookTypeFilter === 'AUDIOBOOK') params.book_type = 'AUDIOBOOK'
      else if (bookTypeFilter === 'EBOOK') params.book_type = 'EBOOK'
      const data = await booksApi.getAll(params)
      setBooks(data)
    } catch { setBooks([]) }
    setLoading(false)
  }

  const loadLibrary = async () => {
    if (!user) return
    try {
      const lib = await purchasesApi.getLibrary()
      setLibraryIds(new Set(lib.map(b => b.id)))
    } catch {}
  }

  useEffect(() => { loadBooks() }, [search, language, bookTypeFilter])
  useEffect(() => { loadLibrary() }, [user])


  return (
    <div className="page container">
      {detailBook && (
        <BookDetailModal
          book={detailBook}
          owned={libraryIds.has(detailBook.id)}
          user={user}
          onClose={() => setDetailBook(null)}
          onBuy={(bk) => { setSelectedBook(bk) }}
          onClaimSuccess={() => { loadLibrary(); loadBooks(); }}
        />
      )}

      {selectedAuthor && (
        <AuthorPublicModal
          authorId={selectedAuthor.id}
          fallbackAuthor={selectedAuthor}
          onClose={() => setSelectedAuthor(null)}
        />
      )}

      {selectedBook && (
        <PaymentModal
          book={selectedBook}
          onClose={() => setSelectedBook(null)}
          onSuccess={() => { loadLibrary(); loadBooks(); setSelectedBook(null) }}
        />
      )}

      <div className="section-header">
        <div>
          <div className="section-title">{t(lang, 'catalog_title')}</div>
          <div className="section-subtitle">{t(lang, 'hero_desc')}</div>
        </div>
      </div>

      {/* Book Type Filter Tabs */}
      <div style={{display:'flex', gap:8, marginBottom:16, flexWrap:'wrap'}}>
        {[
          { key:'ALL', label:'📚 All Books' },
          { key:'EBOOK', label:'📖 eBooks' },
          { key:'AUDIOBOOK', label:'🎧 Audiobooks' },
          { key:'FREE', label:'🎁 Free Books' },
          { key:'GOV', label:'🏛️ National / Gov Books' },
        ].map(tab => (
          <button
            key={tab.key}
            onClick={() => setBookTypeFilter(tab.key)}
            style={{
              padding:'8px 16px', borderRadius:999, fontSize:'0.85rem', fontWeight:600, cursor:'pointer',
              border: bookTypeFilter === tab.key ? 'none' : '2px solid #e2e8f0',
              background: bookTypeFilter === tab.key
                ? tab.key === 'FREE' ? '#16a34a'
                : tab.key === 'GOV' ? '#1d4ed8'
                : tab.key === 'AUDIOBOOK' ? '#9333ea'
                : 'var(--primary)'
                : 'transparent',
              color: bookTypeFilter === tab.key ? '#fff' : 'var(--text-muted)',
              transition: 'all 0.15s',
            }}
          >
            {tab.label}
          </button>
        ))}
      </div>

      {/* Search & Filter Bar */}
      <div style={{display:'flex',gap:12,marginBottom:28,flexWrap:'wrap'}}>
        <input
          className="form-input"
          style={{flex:1,minWidth:200}}
          placeholder={`🔍 ${t(lang, 'search_books')}`}
          value={search}
          onChange={e => setSearch(e.target.value)}
        />
        <select className="form-input form-select catalog-lang-select" value={language} onChange={e => setLanguage(e.target.value)}>
          <option value="">{t(lang, 'all_languages')}</option>
          <option value="Amharic">{t(lang, 'amharic')}</option>
          <option value="English">{t(lang, 'english')}</option>
          <option value="Oromia">{t(lang, 'oromia')}</option>
          <option value="Tigrinya">{t(lang, 'tigrinya')}</option>
        </select>
      </div>

      {loading ? (
        <div className="loading"><div className="spinner" /></div>
      ) : books.length === 0 ? (
        <div className="alert alert-warning">{t(lang, 'no_books_found')}</div>
      ) : (
        <div className="books-grid">
          {books.map(book => {
            const owned = libraryIds.has(book.id)
            return (
              <div key={book.id} className="book-card" style={{cursor:'pointer'}} onClick={() => setDetailBook(book)}>
                {book.cover_image_url ? (
                  <img src={book.cover_image_url} alt={book.title} className="book-cover-img" />
                ) : (
                  <div className="book-cover" style={{fontSize:'4rem'}}>{book.book_type === 'AUDIOBOOK' ? '🎧' : '📖'}</div>
                )}
                <div className="book-info">
                  <div style={{display:'flex', gap:4, flexWrap:'wrap', marginBottom:4}}>
                    {book.is_free && (
                      <span style={{background:'#dcfce7', color:'#166534', fontSize:'0.7rem', fontWeight:700, padding:'2px 7px', borderRadius:999}}>🎁 FREE</span>
                    )}
                    {book.book_type === 'AUDIOBOOK' && (
                      <span style={{background:'#f3e8ff', color:'#7e22ce', fontSize:'0.7rem', fontWeight:700, padding:'2px 7px', borderRadius:999}}>🎧 Audio</span>
                    )}
                    {book.book_type === 'BOTH' && (
                      <span style={{background:'#ede9fe', color:'#5b21b6', fontSize:'0.7rem', fontWeight:700, padding:'2px 7px', borderRadius:999}}>📖🎧 eBook+Audio</span>
                    )}
                  </div>
                  <div className="book-title">{book.title}</div>
                  {book.is_government_book && (
                    <div style={{
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: 4,
                      fontSize: '0.72rem',
                      fontWeight: 700,
                      color: '#1e40af',
                      background: '#dbeafe',
                      padding: '2px 8px',
                      borderRadius: 999,
                      marginTop: 4,
                      marginBottom: 4
                    }}>
                      {t(lang, 'gov_book_badge')}
                    </div>
                  )}
                  {!book.is_government_book && book.eipa_status === 'EIPA_VERIFIED' && (
                    <div style={{
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: 4,
                      fontSize: '0.72rem',
                      fontWeight: 700,
                      color: '#0284c7',
                      background: '#e0f2fe',
                      padding: '2px 8px',
                      borderRadius: 999,
                      marginTop: 4,
                      marginBottom: 4
                    }}>
                      🛡️ {t(lang, 'eipa_verified_badge')}
                    </div>
                  )}
                  <div className="book-author" style={{display:'flex', alignItems:'center', gap:6, flexWrap:'wrap'}}>
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation()
                        setSelectedAuthor({
                          id: book.author_id,
                          username: book.author_name,
                          avatar_url: book.author_avatar_url,
                          bio: book.author_bio,
                          fayda_verified: book.author_fayda_verified,
                        })
                      }}
                      title={`View ${book.author_name}'s bio & profile`}
                      style={{
                        background:'none', border:'none', padding:0, cursor:'pointer',
                        display:'inline-flex', alignItems:'center', gap:5,
                        color:'var(--primary)', fontWeight:600, fontSize:'inherit', textAlign:'left',
                      }}
                    >
                      {book.author_avatar_url && (
                        <img
                          src={book.author_avatar_url}
                          alt={book.author_name}
                          style={{width:18, height:18, borderRadius:'50%', objectFit:'cover', flexShrink:0}}
                          onError={e => { e.target.style.display = 'none' }}
                        />
                      )}
                      <span style={{textDecoration:'underline'}}>{t(lang, 'by')} {book.author_name}</span>
                    </button>
                    {book.author_fayda_verified && (
                      <span style={{fontSize:'0.68rem', fontWeight:700, color:'#0f766e', background:'#ccfbf1', padding:'1px 6px', borderRadius:999}}>
                        🪪 Fayda Verified
                      </span>
                    )}
                  </div>
                  {book.published_at && (
                    <div style={{fontSize:'0.72rem', color:'var(--text-muted)', marginBottom:4}}>
                      📅 Published {new Date(book.published_at).toLocaleDateString()}
                    </div>
                  )}
                  <div className="book-description">{book.description?.substring(0, 90)}{book.description?.length > 90 ? '...' : ''}</div>
                  <div style={{display:'flex', alignItems:'center', gap:8, flexWrap:'wrap', marginTop:8, fontSize:'0.74rem'}}>
                    <span style={{background:'#fef3c7', color:'#92400e', padding:'2px 7px', borderRadius:999, fontWeight:700}}>
                      ⭐ {parseFloat(book.avg_rating || 0).toFixed(1)} ({book.review_count || 0})
                    </span>
                    <span style={{background:'#ecfdf5', color:'#065f46', padding:'2px 7px', borderRadius:999, fontWeight:700}}>
                      📦 {parseInt(book.total_purchases || 0, 10)} {t(lang, 'sold')}
                    </span>
                  </div>
                  <div style={{display:'flex',alignItems:'center',justifyContent:'space-between',marginTop:10}}>
                    <span className="book-price" style={book.is_free ? {color:'#16a34a', fontWeight:700} : {}}>
                      {book.is_free ? '🎁 FREE' : `${book.price} ${t(lang, 'birr')}`}
                    </span>
                    <span className="book-language">{book.language}</span>
                  </div>

                  <div style={{display:'flex', gap:6, marginTop:10}} onClick={e => e.stopPropagation()}>
                    <button
                      className="btn btn-outline btn-sm"
                      style={{flex:1, fontSize:'0.75rem', padding:'6px 8px', justifyContent:'center'}}
                      onClick={() => setDetailBook(book)}
                    >
                      ⭐ Reviews & Details
                    </button>
                    {user ? (
                      owned ? (
                        <div className="btn btn-success btn-sm" style={{flex:1, fontSize:'0.75rem', justifyContent:'center', pointerEvents:'none'}}>
                          {t(lang, 'purchased')}
                        </div>
                      ) : (
                        <button
                          className="btn btn-primary btn-sm"
                          style={{flex:1, fontSize:'0.75rem', justifyContent:'center'}}
                          onClick={() => setSelectedBook(book)}
                        >
                          {t(lang, 'purchase')}
                        </button>
                      )
                    ) : (
                      <Link to="/login" style={{flex:1}}>
                        <button className="btn btn-outline btn-sm" style={{width:'100%', fontSize:'0.75rem', justifyContent:'center'}}>
                          {t(lang, 'login_register')}
                        </button>
                      </Link>
                    )}
                  </div>
                </div>
              </div>
            )
          })}
        </div>
      )}
    </div>
  )
}

// ─── Author Profile & Onboarding Page ─────────────────────────────────────────
function AuthorProfilePage() {
  const { lang } = useLang()
  const { user } = useAuthCtx()
  const navigate = useNavigate()
  const [profile, setProfile] = useState({
    username: '', email: '', avatar_url: '', bio: '', cbe_account: '', telebirr_phone: '', has_payout_configured: false,
    fayda_verified: false, fayda_fan_masked: '', fayda_verified_name: '', fayda_verified_at: null,
  })
  const [faydaStatus, setFaydaStatus] = useState({ mode: 'TEST', has_live_credentials: false })
  const [faydaLoading, setFaydaLoading] = useState(false)
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [avatarUploading, setAvatarUploading] = useState(false)
  const [msg, setMsg] = useState(null)

  const handleAvatarUpload = async (e) => {
    const file = e.target.files?.[0]
    if (!file) return
    setAvatarUploading(true)
    setMsg(null)
    try {
      const res = await uploadApi.uploadImage(file)
      const uploadedUrl = res?.url || ''
      if (!uploadedUrl) throw new Error('Upload returned no image URL.')
      setProfile(p => ({ ...p, avatar_url: uploadedUrl }))
      setMsg({ type: 'success', text: '✅ Profile picture uploaded! Click Save to publish your updated profile.' })
    } catch (err) {
      setMsg({ type: 'error', text: '❌ ' + (err.response?.data?.message || err.message || 'Image upload failed.') })
    } finally {
      setAvatarUploading(false)
      e.target.value = ''
    }
  }

  useEffect(() => {
    const qs = new URLSearchParams(window.location.search)
    const fResult = qs.get('fayda')
    const fMsg = qs.get('fayda_msg')
    if (fResult === 'verified') {
      setMsg({ type: 'success', text: `🪪 Fayda National ID Verified! ${fMsg || ''}` })
      window.history.replaceState({}, '', window.location.pathname)
    } else if (fResult === 'cancelled' || fResult === 'error') {
      setMsg({ type: 'error', text: `⚠️ ${fMsg || 'Fayda verification did not complete.'}` })
      window.history.replaceState({}, '', window.location.pathname)
    }

    Promise.all([
      authorApi.getProfile(),
      faydaApi.getStatus().catch(() => null),
    ])
      .then(([p, fs]) => {
        setProfile({
          username: p.username || '',
          email: p.email || '',
          avatar_url: p.avatar_url || '',
          bio: p.bio || '',
          cbe_account: p.cbe_account || '',
          telebirr_phone: p.telebirr_phone || '',
          has_payout_configured: Boolean(p.has_payout_configured),
          fayda_verified: Boolean(p.fayda_verified),
          fayda_fan_masked: p.fayda_fan_masked || '',
          fayda_verified_name: p.fayda_verified_name || '',
          fayda_verified_at: p.fayda_verified_at || null,
        })
        if (fs) setFaydaStatus(fs)
      })
      .catch(() => {})
      .finally(() => setLoading(false))
  }, [])

  const handleVerifyFayda = async () => {
    setFaydaLoading(true)
    setMsg(null)
    try {
      const returnTo = `${window.location.origin}/profile`
      const res = await faydaApi.initiate(returnTo)
      if (res?.authorize_url) {
        window.location.href = res.authorize_url
        return
      }
      setMsg({ type: 'error', text: 'Could not start Fayda verification flow.' })
    } catch (err) {
      setMsg({ type: 'error', text: err.response?.data?.message || 'Failed to start Fayda verification.' })
    } finally {
      setFaydaLoading(false)
    }
  }

  const handleSubmit = async (e) => {
    e.preventDefault()
    setMsg(null)
    setSaving(true)
    try {
      const res = await authorApi.updateProfile({
        avatar_url: profile.avatar_url.trim(),
        bio: profile.bio.trim(),
        cbe_account: profile.cbe_account.trim(),
        telebirr_phone: profile.telebirr_phone.trim(),
      })
      setProfile(prev => ({
        ...prev,
        ...res.profile,
        has_payout_configured: Boolean(res.profile.has_payout_configured)
      }))
      setMsg({ type: 'success', text: '✅ Profile & payment accounts saved successfully! You are now eligible to publish books.' })
    } catch (err) {
      setMsg({ type: 'error', text: '❌ ' + (err.response?.data?.message || 'Failed to update profile') })
    } finally {
      setSaving(false)
    }
  }

  const isComplete = Boolean(profile.cbe_account?.trim() && profile.telebirr_phone?.trim())

  return (
    <div className="page container" style={{maxWidth: 720}}>
      <div className="section-title" style={{marginBottom:8}}>{t(lang, 'author_profile_title')}</div>
      <div className="section-subtitle" style={{marginBottom:24}}>{t(lang, 'author_profile_subtitle')}</div>

      {!isComplete && !loading && (
        <div className="alert alert-warning" style={{marginBottom: 24, display:'flex', gap:12, alignItems:'flex-start'}}>
          <span style={{fontSize:'1.6rem'}}>⚠️</span>
          <div>
            <strong>Mandatory Author Setup:</strong> Both your <strong>Commercial Bank of Ethiopia (CBE) Account</strong> and <strong>Telebirr phone number</strong> are required before you can publish books. This guarantees that your 93% share from every book sale is properly transferred to you.
          </div>
        </div>
      )}

      {msg && (
        <div className={`alert ${msg.type === 'success' ? 'alert-success' : 'alert-error'}`} style={{marginBottom:20}}>
          {msg.text}
        </div>
      )}

      <div className="card" style={{marginBottom: 24}}>
        <div style={{display:'flex', alignItems:'center', gap:18, borderBottom:'1px solid var(--border)', paddingBottom:20, marginBottom:24}}>
          <div style={{
            width: 72, height: 72, borderRadius: '50%', overflow:'hidden', background:'var(--primary)',
            color:'white', display:'flex', alignItems:'center', justifyContent:'center', fontSize:'1.8rem', fontWeight:700,
            border:'3px solid var(--border)'
          }}>
            {profile.avatar_url ? (
              <img
                src={profile.avatar_url}
                alt="Profile"
                style={{width:'100%', height:'100%', objectFit:'cover'}}
                onError={(e) => { e.target.style.display = 'none' }}
              />
            ) : (
              (profile.username || 'A')[0].toUpperCase()
            )}
          </div>
          <div>
            <h3 style={{margin:0, fontSize:'1.2rem'}}>{profile.username || user?.username}</h3>
            <div style={{color:'var(--text-muted)', fontSize:'0.88rem', margin:'2px 0 6px'}}>{profile.email || user?.email}</div>
            <div style={{display:'flex', gap:8, flexWrap:'wrap'}}>
              <span className="badge badge-green">AUTHOR</span>
              {profile.fayda_verified ? (
                <span className="badge" style={{background:'#ccfbf1', color:'#0f766e'}}>🪪 Fayda Verified</span>
              ) : (
                <span className="badge" style={{background:'#f1f5f9', color:'#475569'}}>Fayda Unverified</span>
              )}
              {isComplete ? (
                <span className="badge badge-green">✓ Ready to Publish</span>
              ) : (
                <span className="badge" style={{background:'#fef3c7', color:'#92400e'}}>⚠️ Payment Setup Required</span>
              )}
            </div>
          </div>
        </div>

        <form onSubmit={handleSubmit}>
          {/* Profile Picture Upload & URL */}
          <div className="form-group">
            <label className="form-label">{t(lang, 'profile_picture_url')}</label>
            <div style={{display:'flex', gap:10, alignItems:'center', flexWrap:'wrap', marginBottom:8}}>
              <label className="btn btn-outline btn-sm" style={{cursor: avatarUploading ? 'wait' : 'pointer', margin:0}}>
                {avatarUploading ? 'Uploading...' : '📷 Upload Photo (PNG, JPEG, WEBP, GIF...)'}
                <input
                  type="file"
                  accept="image/*,.png,.jpg,.jpeg,.webp,.gif,.bmp,.heic,.heif,.avif"
                  onChange={handleAvatarUpload}
                  disabled={avatarUploading}
                  style={{display:'none'}}
                />
              </label>
              {profile.avatar_url && (
                <button
                  type="button"
                  className="btn btn-outline btn-sm"
                  onClick={() => setProfile(p => ({ ...p, avatar_url: '' }))}
                >
                  Remove Photo
                </button>
              )}
            </div>
            <input
              type="url"
              className="form-input"
              value={profile.avatar_url}
              onChange={(e) => setProfile(p => ({ ...p, avatar_url: e.target.value }))}
              placeholder="Or paste image URL (https://...)"
            />
            <div style={{fontSize:'0.78rem', color:'var(--text-muted)', marginTop:4}}>
              Supports PNG, JPEG, WEBP, GIF, BMP, HEIC &amp; AVIF (max 10 MB). Displayed when readers tap your name.
            </div>
          </div>

          {/* Biography */}
          <div className="form-group">
            <label className="form-label">{t(lang, 'biography')}</label>
            <textarea
              className="form-input"
              rows={4}
              value={profile.bio}
              onChange={(e) => setProfile(p => ({ ...p, bio: e.target.value }))}
              placeholder={t(lang, 'bio_placeholder')}
              style={{resize:'vertical'}}
            />
            <div style={{fontSize:'0.78rem', color:'var(--text-muted)', marginTop:4}}>
              Short bio introducing your background, writing style, and previous publications.
            </div>
          </div>

          {/* Payment Section Box */}
          <div style={{
            background:'#f8fafc',
            border:'1.5px solid #cbd5e1',
            borderRadius:12,
            padding:20,
            marginBottom:24
          }}>
            <h4 style={{margin:'0 0 14px 0', fontSize:'1rem', color:'var(--primary)'}}>
              💳 Mandatory Payout Channels
            </h4>

            {/* CBE Account */}
            <div className="form-group">
              <label className="form-label">
                🏦 Commercial Bank of Ethiopia (CBE) Account *
              </label>
              <input
                type="text"
                className="form-input"
                value={profile.cbe_account}
                onChange={(e) => setProfile(p => ({ ...p, cbe_account: e.target.value }))}
                placeholder="e.g. 1000528841817 (13 digits)"
                maxLength={20}
                required
                style={{letterSpacing:1, fontFamily:'monospace', fontSize:'1rem'}}
              />
              <div style={{fontSize:'0.78rem', color:'var(--text-muted)', marginTop:4}}>
                Used for CBE Birr checkout payouts and bank deposits.
              </div>
            </div>

            {/* Telebirr Phone */}
            <div className="form-group" style={{marginBottom:0}}>
              <label className="form-label">
                📱 Telebirr Phone Number *
              </label>
              <input
                type="text"
                className="form-input"
                value={profile.telebirr_phone}
                onChange={(e) => setProfile(p => ({ ...p, telebirr_phone: e.target.value }))}
                placeholder="e.g. 0960595758 or 07XXXXXXXX"
                maxLength={15}
                required
                style={{letterSpacing:1, fontFamily:'monospace', fontSize:'1rem'}}
              />
              <div style={{fontSize:'0.78rem', color:'var(--text-muted)', marginTop:4}}>
                Used for instant Telebirr mobile wallet disbursements.
              </div>
            </div>
          </div>

          {/* Fayda National ID Identity Verification Card */}
          <div style={{
            background: profile.fayda_verified ? '#f0fdfa' : '#f8fafc',
            border: `1.5px solid ${profile.fayda_verified ? '#14b8a6' : '#cbd5e1'}`,
            borderRadius: 12,
            padding: 18,
            marginBottom: 20,
          }}>
            <div style={{display:'flex', justifyContent:'space-between', alignItems:'center', gap:12, flexWrap:'wrap'}}>
              <div>
                <h4 style={{margin:'0 0 4px 0', fontSize:'1rem', color:'#0f766e'}}>
                  🇪🇹 Fayda National ID Identity Verification ({faydaStatus.mode === 'TEST' ? 'Sandbox Test Mode' : faydaStatus.mode})
                </h4>
                {profile.fayda_verified ? (
                  <div style={{fontSize:'0.84rem', color:'#115e59', lineHeight:1.5}}>
                    ✓ Verified Legal Name: <strong>{profile.fayda_verified_name}</strong> · FAN: <code>{profile.fayda_fan_masked}</code>
                    {profile.fayda_verified_at && <> · Verified {new Date(profile.fayda_verified_at).toLocaleDateString()}</>}
                  </div>
                ) : (
                  <div style={{fontSize:'0.82rem', color:'var(--text-muted)', lineHeight:1.5}}>
                    Verify via Fayda eSignet.
                  </div>
                )}
              </div>
              <button
                type="button"
                className={`btn btn-sm ${profile.fayda_verified ? 'btn-outline' : 'btn-primary'}`}
                onClick={handleVerifyFayda}
                disabled={faydaLoading}
                style={{whiteSpace:'nowrap'}}
              >
                {faydaLoading ? 'Connecting...' : profile.fayda_verified ? '↻ Re-Verify with Fayda' : '🪪 Verify with Fayda'}
              </button>
            </div>
          </div>

          <div style={{display:'flex', gap:12}}>
            <button
              type="submit"
              className="btn btn-primary"
              style={{flex:1, justifyContent:'center', padding:'14px'}}
              disabled={saving}
            >
              {saving ? t(lang, 'please_wait') : `💾 ${t(lang, 'save_profile_btn')}`}
            </button>
            {isComplete && (
              <>
                <button
                  type="button"
                  className="btn btn-outline"
                  onClick={() => navigate('/revenue')}
                  style={{padding:'14px 16px', whiteSpace:'nowrap'}}
                >
                  ✍️ Author Dashboard
                </button>
                <button
                  type="button"
                  className="btn btn-outline"
                  onClick={() => navigate('/publish')}
                  style={{padding:'14px 18px', whiteSpace:'nowrap'}}
                >
                  Publish Book →
                </button>
              </>
            )}
          </div>
        </form>
      </div>
    </div>
  )
}

// ─── Publish Page (Authors) ───────────────────────────────────────────────────
function PublishPage() {
  const { lang } = useLang()
  const navigate = useNavigate()
  const location = useLocation()
  const prefill = location.state || {}
  const [hasPayout, setHasPayout] = useState(false)
  const [marketPolicy, setMarketPolicy] = useState({ max_book_price: 500, tax_rate_pct: 15 })
  const [form, setForm] = useState({
    title: prefill.title || '', description: prefill.description || '', price: '', language: 'Amharic', genre: prefill.genre || '',
    file_url: '', cover_image_url: prefill.cover_image_url || '', patent_url: '',
    eipa_reg_number: '', eipa_doc_url: '', gov_institution: ''
  })
  const [success, setSuccess] = useState('')
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(false)
  const [copyrightReport, setCopyrightReport] = useState(null)
  const [copyrightChecking, setCopyrightChecking] = useState(false)

  const [pdfFile, setPdfFile] = useState(null)
  const [pdfUploading, setPdfUploading] = useState(false)
  const [pdfProgress, setPdfProgress] = useState(0)
  const [pdfUploadError, setPdfUploadError] = useState('')
  const [coverFile, setCoverFile] = useState(null)
  const [coverUploading, setCoverUploading] = useState(false)
  const [coverProgress, setCoverProgress] = useState(0)
  const [coverUploadError, setCoverUploadError] = useState('')
  const [copyrightDocFile, setCopyrightDocFile] = useState(null)
  const [copyrightDocUploading, setCopyrightDocUploading] = useState(false)
  const [copyrightDocProgress, setCopyrightDocProgress] = useState(0)
  const [copyrightDocUploadError, setCopyrightDocUploadError] = useState('')
  // Book type & audiobook state
  const [bookType, setBookType] = useState('EBOOK')
  const [isFree, setIsFree] = useState(false)
  const [isGovernmentBook, setIsGovernmentBook] = useState(false)
  const [audioFile, setAudioFile] = useState(null)
  const [audioUploading, setAudioUploading] = useState(false)
  const [audioProgress, setAudioProgress] = useState(0)
  const [audioUploadError, setAudioUploadError] = useState('')

  useEffect(() => {
    authorApi.getProfile()
      .then(p => {
        setHasPayout(Boolean(p.has_payout_configured))
      })
      .catch(() => {})
    booksApi.getMarketPolicy()
      .then(pol => {
        if (pol) setMarketPolicy(pol)
      })
      .catch(() => {})
  }, [])

  const change = (e) => setForm(f => ({ ...f, [e.target.name]: e.target.value }))

  const handlePdfFileSelect = async (e) => {
    const file = e.target.files[0]
    if (!file) return
    if (file.type !== 'application/pdf') {
      setPdfUploadError('Please choose a valid PDF file.')
      return
    }
    setPdfFile(file)
    setPdfUploadError('')
    setPdfUploading(true)
    setPdfProgress(10)
    try {
      const res = await uploadApi.uploadPdf(file, (progressEvent) => {
        if (progressEvent.total) {
          const pct = Math.round((progressEvent.loaded * 100) / progressEvent.total)
          setPdfProgress(pct)
        }
      })
      setForm(f => ({ ...f, file_url: res.url }))
      setPdfProgress(100)
    } catch (err) {
      setPdfUploadError(err.response?.data?.message || 'Failed to upload PDF file')
    } finally {
      setPdfUploading(false)
    }
  }

  const handleCoverFileSelect = async (e) => {
    const file = e.target.files[0]
    if (!file) return
    if (!file.type.startsWith('image/')) {
      setCoverUploadError('Please choose an image file (JPG, PNG).')
      return
    }
    setCoverFile(file)
    setCoverUploadError('')
    setCoverUploading(true)
    setCoverProgress(10)
    try {
      const res = await uploadApi.uploadImage(file, (progressEvent) => {
        if (progressEvent.total) {
          const pct = Math.round((progressEvent.loaded * 100) / progressEvent.total)
          setCoverProgress(pct)
        }
      })
      setForm(f => ({ ...f, cover_image_url: res.url }))
      setCoverProgress(100)
    } catch (err) {
      setCoverUploadError(err.response?.data?.message || 'Failed to upload cover image')
    } finally {
      setCoverUploading(false)
    }
  }

  const handleCopyrightCheck = async () => {
    setCopyrightChecking(true)
    setCopyrightReport(null)
    try {
      const report = await booksApi.checkCopyright({
        title: form.title,
        description: form.description,
        file_url: form.file_url,
        eipa_reg_number: form.eipa_reg_number,
        eipa_doc_url: form.eipa_doc_url || form.patent_url,
        is_government_book: isGovernmentBook,
        gov_institution: form.gov_institution,
      })
      setCopyrightReport(report)
    } catch (err) {
      setCopyrightReport({ error: 'Could not run copyright check. Ensure the backend is running.' })
    }
    setCopyrightChecking(false)
  }

  const handleCopyrightDocSelect = async (e) => {
    const file = e.target.files[0]
    if (!file) return
    setCopyrightDocFile(file)
    setCopyrightDocUploadError('')
    setCopyrightDocUploading(true)
    setCopyrightDocProgress(15)
    try {
      const res = await uploadApi.uploadCopyright(file, (progressEvent) => {
        if (progressEvent.total) {
          setCopyrightDocProgress(Math.round((progressEvent.loaded * 100) / progressEvent.total))
        }
      })
      setForm(f => ({ ...f, eipa_doc_url: res.url, patent_url: res.url }))
      setCopyrightDocProgress(100)
    } catch (err) {
      setCopyrightDocUploadError(err.response?.data?.message || 'Failed to upload copyright document')
    } finally {
      setCopyrightDocUploading(false)
    }
  }

  const handleAudioFileSelect = async (e) => {
    const file = e.target.files[0]
    if (!file) return
    const allowed = ['audio/mpeg','audio/mp3','audio/mp4','audio/m4a','audio/x-m4a','audio/wav','audio/aac','audio/ogg','audio/webm']
    if (!allowed.includes(file.type) && !file.name.match(/\.(mp3|m4a|wav|aac|ogg|webm)$/i)) {
      setAudioUploadError('Please choose an audio file (MP3, M4A, WAV, AAC, OGG).')
      return
    }
    setAudioFile(file)
    setAudioUploadError('')
    setAudioUploading(true)
    setAudioProgress(5)
    try {
      const res = await uploadApi.uploadAudio(file, (progressEvent) => {
        if (progressEvent.total) {
          const pct = Math.round((progressEvent.loaded * 100) / progressEvent.total)
          setAudioProgress(pct)
        }
      })
      setForm(f => ({ ...f, audio_url: res.url }))
      setAudioProgress(100)
    } catch (err) {
      setAudioUploadError(err.response?.data?.message || 'Failed to upload audio file')
    } finally {
      setAudioUploading(false)
    }
  }

  const parsedBasePrice = isFree ? 0 : (parseFloat(form.price) || 0)
  const maxAllowedPrice = parseFloat(marketPolicy.max_book_price || 500)
  const taxRatePct = parseFloat(marketPolicy.tax_rate_pct || 15)
  const calculatedTax = isFree ? 0 : parseFloat((parsedBasePrice * (taxRatePct / 100)).toFixed(2))
  const finalReaderPrice = isFree ? 0 : parseFloat((parsedBasePrice + calculatedTax).toFixed(2))
  const isOverPriceCap = !isFree && parsedBasePrice > maxAllowedPrice

  const submit = async (e) => {
    e.preventDefault()
    if (!hasPayout) {
      setError('You must complete your CBE Bank Account and Telebirr phone number before publishing books.')
      return
    }
    if (!form.genre) {
      setError('Please select a genre for your book.')
      return
    }
    if (!isGovernmentBook && !(form.eipa_doc_url || form.patent_url || '').trim()) {
      setError('Copyright Documentation is mandatory. Please upload your Copyright / EIPA document or provide its URL.')
      return
    }
    if (isOverPriceCap) {
      setError(`Price exceeds the Admin market cap (${maxAllowedPrice.toFixed(0)} ETB max). Please lower your base price.`)
      return
    }

    setError('')
    setSuccess('')
    setLoading(true)
    try {
      const payload = {
        ...form,
        book_type: bookType,
        is_free: isFree || form.price === '0' || form.price === 0,
        price: isFree ? 0 : form.price,
        is_government_book: isGovernmentBook,
        gov_institution: isGovernmentBook ? form.gov_institution : '',
        eipa_doc_url: isGovernmentBook ? '' : (form.eipa_doc_url || form.patent_url),
        patent_url: isGovernmentBook ? '' : (form.patent_url || form.eipa_doc_url),
      }
      const result = await booksApi.create(payload)
      const status = result.audit?.copyright_status || result.copyright_status
      if (status === 'FLAGGED') {
        setSuccess(`🚩 "${result.title}" completed automated content checking and was FLAGGED for Admin review. It is now in Admin → Pending Books where an admin will approve or block it.`)
      } else {
        setSuccess(`⏳ "${result.title}" passed automated content checking (copyright, authorship, repetition, online sources & similarity) and is now in Admin → Pending Books awaiting approval to go live.`)
      }
      setForm({ title: '', description: '', price: '', language: 'Amharic', genre: '', file_url: '', cover_image_url: '', patent_url: '', eipa_reg_number: '', eipa_doc_url: '', gov_institution: '', audio_url: '' })
      setBookType('EBOOK')
      setIsFree(false)
      setIsGovernmentBook(false)
      setAudioFile(null)
      setCopyrightReport(null)
    } catch (err) {
      const serverMsg = err.response?.data?.audit?.flag_reasons?.[0] || err.response?.data?.message
      setError(serverMsg || 'Failed to publish book. Please try again.')
    }
    setLoading(false)
  }

  const riskColor = (score) => {
    if (score >= 85) return '#dc2626'
    if (score >= 35) return '#eab308'
    return '#16a34a'
  }

  return (
    <div className="page container" style={{maxWidth: 720}}>
      <div className="section-title" style={{marginBottom:8}}>{t(lang, 'publish_book')}</div>
      <div className="section-subtitle" style={{marginBottom:24}}>{t(lang, 'publish_subtitle')}</div>

      {/* Mandatory Payment Gating Warning */}
      {!hasPayout && (
        <div style={{background:'#fee2e2', border:'2px solid #ef4444', borderRadius:12, padding:20, marginBottom:24}}>
          <h4 style={{margin:'0 0 6px', color:'#991b1b', fontSize:'1.1rem'}}>
            🚫 Publication Blocked: Payment Setup Required
          </h4>
          <p style={{margin:'0 0 16px', color:'#7f1d1d', fontSize:'0.9rem', lineHeight:1.6}}>
            {t(lang, 'payment_gate_warning')}
          </p>
          <button className="btn btn-primary" onClick={() => navigate('/profile')}>
            {t(lang, 'complete_profile_cta')}
          </button>
        </div>
      )}

      {success && <div className="alert alert-success">{success}</div>}
      {error && <div className="alert alert-error">{error}</div>}
      <div className="card">
        <form onSubmit={submit}>
          <div className="form-group">
            <label className="form-label">{t(lang, 'book_title')} *</label>
            <input name="title" value={form.title} onChange={change} className="form-input" placeholder="Enter your book title" required />
          </div>
          <div className="form-group">
            <label className="form-label">{t(lang, 'description')} *</label>
            <textarea name="description" value={form.description} onChange={change} className="form-input" rows={4} placeholder="Describe your book..." required style={{resize:'vertical'}} />
          </div>

          {/* Genre & Language Row */}
          <div className="grid-2">
            <div className="form-group">
              <label className="form-label">{t(lang, 'genre')} *</label>
              <select name="genre" value={form.genre} onChange={change} className="form-input form-select" required>
                <option value="">-- {t(lang, 'select_genre')} --</option>
                <option value="Fiction">Fiction (ልብወለድ)</option>
                <option value="Non-Fiction">Non-Fiction (እውነታዊ ጽሑፍ)</option>
                <option value="History">History (ታሪክ)</option>
                <option value="Romance">Romance (የፍቅር)</option>
                <option value="Biography">Biography & Memoir (የሕይወት ታሪክ)</option>
                <option value="Poetry">Poetry (ግጥም)</option>
                <option value="Religious">Religious & Spiritual (መንፈሳዊ)</option>
                <option value="Children">Children & Youth (የህፃናት እና ወጣቶች)</option>
                <option value="Education">Education & Academic (ትምህርታዊ)</option>
                <option value="Business">Self-Help & Business (ቢዝነስ)</option>
                <option value="Philosophy">Philosophy & Politics (ፍልስፍና)</option>
                <option value="Science">Science & Technology (ሳይንስ)</option>
                <option value="Other">Other (ሌላ)</option>
              </select>
            </div>
            <div className="form-group">
              <label className="form-label">{t(lang, 'language')}</label>
              <select name="language" value={form.language} onChange={change} className="form-input form-select">
                <option value="Amharic">{t(lang, 'amharic')}</option>
                <option value="English">{t(lang, 'english')}</option>
                <option value="Oromia">{t(lang, 'oromia')}</option>
                <option value="Tigrinya">{t(lang, 'tigrinya')}</option>
              </select>
            </div>
          </div>
          <div className="form-group">
            <label className="form-label" style={{display:'flex', justifyContent:'space-between', alignItems:'center', flexWrap:'wrap', gap:6}}>
              <span>{t(lang, 'price_birr')} (Author Base Price)</span>
              <span className="badge badge-green" style={{fontSize:'0.75rem'}}>
                Admin Market Limit: ≤ {maxAllowedPrice.toFixed(0)} ETB
              </span>
            </label>
            <input
              type="number"
              name="price"
              value={isFree ? '0' : form.price}
              onChange={change}
              className="form-input"
              placeholder={`Enter price (max ${maxAllowedPrice.toFixed(0)} ETB)`}
              min="0"
              max={maxAllowedPrice}
              step="0.01"
              disabled={isFree}
            />
            {isOverPriceCap && (
              <div style={{color:'#dc2626', fontSize:'0.82rem', fontWeight:600, marginTop:6}}>
                ⚠️ Price Limit Exceeded: Base price ({parsedBasePrice} ETB) cannot exceed Admin limit of {maxAllowedPrice.toFixed(0)} ETB.
              </div>
            )}
            {!isFree && parsedBasePrice > 0 && (
              <div style={{
                marginTop:10, background:'#f0fdf4', border:'1px solid #86efac',
                borderRadius:8, padding:'10px 14px', fontSize:'0.85rem'
              }}>
                <div style={{display:'flex', justifyContent:'space-between', marginBottom:3}}>
                  <span>Author Base Price:</span>
                  <strong>{parsedBasePrice.toFixed(2)} ETB</strong>
                </div>
                <div style={{display:'flex', justifyContent:'space-between', marginBottom:3, color:'#b45309'}}>
                  <span>+ {taxRatePct}% Tax (Automatically Added):</span>
                  <strong>+{calculatedTax.toFixed(2)} ETB</strong>
                </div>
                <div style={{display:'flex', justifyContent:'space-between', paddingTop:5, borderTop:'1px solid #bbf7d0', color:'var(--primary)', fontSize:'0.95rem'}}>
                  <strong>Final Book Price for Readers:</strong>
                  <strong>{finalReaderPrice.toFixed(2)} ETB</strong>
                </div>
              </div>
            )}
          </div>

          {/* ─── Book Type & Free Book Toggles ─── */}
          <div className="grid-2" style={{marginBottom:16}}>
            <div>
              <label className="form-label" style={{fontWeight:700}}>📚 Book Type</label>
              <div className="book-type-group">
                {['EBOOK','AUDIOBOOK','BOTH'].map(type => (
                  <button
                    key={type}
                    type="button"
                    onClick={() => setBookType(type)}
                    style={{
                      padding:'7px 14px', borderRadius:8, fontSize:'0.82rem', fontWeight:600, cursor:'pointer', border:'2px solid',
                      borderColor: bookType === type ? 'var(--primary)' : '#e2e8f0',
                      background: bookType === type ? 'var(--primary)' : 'transparent',
                      color: bookType === type ? '#fff' : 'var(--text-muted)',
                    }}
                  >
                    {type === 'EBOOK' ? '📖 eBook' : type === 'AUDIOBOOK' ? '🎧 Audio' : '📖🎧 Both'}
                  </button>
                ))}
              </div>
            </div>
            <div>
              <label className="form-label" style={{fontWeight:700}}>🎁 Free Book</label>
              <div
                style={{marginTop:6, display:'flex', alignItems:'center', gap:12, padding:'10px 16px', borderRadius:8, border:`2px solid ${isFree ? '#16a34a' : '#e2e8f0'}`, background: isFree ? '#f0fdf4' : 'transparent', cursor:'pointer'}}
                onClick={() => setIsFree(f => !f)}
              >
                <div style={{width:40, height:22, borderRadius:11, background: isFree ? '#16a34a' : '#d1d5db', position:'relative', transition:'background 0.2s', flexShrink:0}}>
                  <div style={{width:18, height:18, borderRadius:'50%', background:'#fff', position:'absolute', top:2, left: isFree ? 20 : 2, transition:'left 0.2s', boxShadow:'0 1px 3px rgba(0,0,0,0.3)'}} />
                </div>
                <span style={{fontSize:'0.85rem', fontWeight:600, color: isFree ? '#166534' : 'var(--text-muted)'}}>
                  {isFree ? '✓ This book is FREE for all readers' : 'Enable to offer for free'}
                </span>
              </div>
            </div>
          </div>

          {/* ─── Audio File Upload (shown when AUDIOBOOK or BOTH) ─── */}
          {(bookType === 'AUDIOBOOK' || bookType === 'BOTH') && (
            <div className="form-group" style={{background:'#fdf4ff', padding:16, borderRadius:8, border:'2px solid #c084fc', marginBottom:16}}>
              <label className="form-label" style={{fontWeight:700, display:'flex', justifyContent:'space-between'}}>
                <span>🎧 Audiobook File {bookType === 'AUDIOBOOK' ? '*' : '(Optional for BOTH)'}</span>
                {form.audio_url && <span style={{color:'#9333ea', fontSize:'0.8rem'}}>✓ Audio Uploaded</span>}
              </label>
              <div style={{display:'flex', gap:10, alignItems:'center', marginBottom:8}}>
                <label className="btn btn-outline btn-sm" style={{cursor:'pointer', margin:0, whiteSpace:'nowrap', borderColor:'#c084fc', color:'#9333ea'}}>
                  🎵 {audioUploading ? `Uploading (${audioProgress}%)` : 'Choose Audio File'}
                  <input
                    type="file"
                    accept="audio/*,.mp3,.m4a,.wav,.aac,.ogg"
                    onChange={handleAudioFileSelect}
                    style={{display:'none'}}
                    disabled={audioUploading}
                  />
                </label>
                <span style={{fontSize:'0.82rem', color:'var(--text-muted)', overflow:'hidden', textOverflow:'ellipsis', whiteSpace:'nowrap'}}>
                  {audioFile ? audioFile.name : 'MP3, M4A, WAV, AAC, OGG (Max 150MB)'}
                </span>
              </div>
              {audioUploading && (
                <div style={{width:'100%', background:'#e2e8f0', borderRadius:4, height:6, overflow:'hidden', marginBottom:8}}>
                  <div style={{width:`${audioProgress}%`, background:'#9333ea', height:'100%', transition:'width 0.2s'}} />
                </div>
              )}
              {audioUploadError && (
                <div style={{color:'#dc2626', fontSize:'0.8rem', marginBottom:8}}>⚠️ {audioUploadError}</div>
              )}
            </div>
          )}

          {/* ─── PDF Book Upload ─── */}
          <div className="form-group" style={{background:'#f8fafc', padding:16, borderRadius:8, border:'1px solid #e2e8f0'}}>
            <label className="form-label" style={{fontWeight:700, display:'flex', justifyContent:'space-between'}}>
              <span>📄 Book PDF File *</span>
              {form.file_url && <span style={{color:'#16a34a', fontSize:'0.8rem'}}>✓ Ready / Uploaded</span>}
            </label>
            
            <div style={{display:'flex', gap:10, alignItems:'center', marginBottom:8}}>
              <label className="btn btn-outline btn-sm" style={{cursor:'pointer', margin:0, whiteSpace:'nowrap'}}>
                📂 {pdfUploading ? `Uploading (${pdfProgress}%)` : 'Choose PDF File'}
                <input
                  type="file"
                  accept="application/pdf"
                  onChange={handlePdfFileSelect}
                  style={{display:'none'}}
                  disabled={pdfUploading}
                />
              </label>
              <span style={{fontSize:'0.82rem', color:'var(--text-muted)', overflow:'hidden', textOverflow:'ellipsis', whiteSpace:'nowrap'}}>
                {pdfFile ? pdfFile.name : 'No file selected yet (Max 50MB)'}
              </span>
            </div>

            {pdfUploading && (
              <div style={{width:'100%', background:'#e2e8f0', borderRadius:4, height:6, overflow:'hidden', marginBottom:8}}>
                <div style={{width:`${pdfProgress}%`, background:'#0284c7', height:'100%', transition:'width 0.2s'}} />
              </div>
            )}

            {pdfUploadError && (
              <div style={{color:'#dc2626', fontSize:'0.8rem', marginBottom:8}}>⚠️ {pdfUploadError}</div>
            )}

            <div style={{marginTop:6}}>
              <span style={{fontSize:'0.75rem', color:'var(--text-muted)'}}>Or provide an existing PDF link:</span>
              <input
                name="file_url"
                value={form.file_url}
                onChange={change}
                className="form-input"
                style={{fontSize:'0.82rem', marginTop:2}}
                placeholder="https://... or uploaded automatically above"
                required
              />
            </div>
          </div>

          {/* ─── Cover Image Upload ─── */}
          <div className="form-group" style={{background:'#f8fafc', padding:16, borderRadius:8, border:'1px solid #e2e8f0'}}>
            <label className="form-label" style={{fontWeight:700, display:'flex', justifyContent:'space-between'}}>
              <span>🖼️ Book Cover Image</span>
              {form.cover_image_url && <span style={{color:'#16a34a', fontSize:'0.8rem'}}>✓ Ready / Uploaded</span>}
            </label>

            <div style={{display:'flex', gap:10, alignItems:'center', marginBottom:8}}>
              <label className="btn btn-outline btn-sm" style={{cursor:'pointer', margin:0, whiteSpace:'nowrap'}}>
                📷 {coverUploading ? `Uploading (${coverProgress}%)` : 'Choose Cover Image'}
                <input
                  type="file"
                  accept="image/*"
                  onChange={handleCoverFileSelect}
                  style={{display:'none'}}
                  disabled={coverUploading}
                />
              </label>
              <span style={{fontSize:'0.82rem', color:'var(--text-muted)', overflow:'hidden', textOverflow:'ellipsis', whiteSpace:'nowrap'}}>
                {coverFile ? coverFile.name : 'JPG, PNG (Max 5MB)'}
              </span>
            </div>

            {coverUploading && (
              <div style={{width:'100%', background:'#e2e8f0', borderRadius:4, height:6, overflow:'hidden', marginBottom:8}}>
                <div style={{width:`${coverProgress}%`, background:'#16a34a', height:'100%', transition:'width 0.2s'}} />
              </div>
            )}

            {coverUploadError && (
              <div style={{color:'#dc2626', fontSize:'0.8rem', marginBottom:8}}>⚠️ {coverUploadError}</div>
            )}

            <div style={{marginTop:6}}>
              <span style={{fontSize:'0.75rem', color:'var(--text-muted)'}}>Or provide an existing image link:</span>
              <input
                name="cover_image_url"
                value={form.cover_image_url}
                onChange={change}
                className="form-input"
                style={{fontSize:'0.82rem', marginTop:2}}
                placeholder="https://... or uploaded automatically above"
              />
            </div>
          </div>

          {/* ─── Governmental (National) Book Toggle ─── */}
          <div style={{
            background: isGovernmentBook ? '#eff6ff' : '#f8fafc',
            border: `2px solid ${isGovernmentBook ? '#2563eb' : '#cbd5e1'}`,
            borderRadius: 10,
            padding: 16,
            marginBottom: 18,
          }}>
            <div style={{display:'flex', justifyContent:'space-between', alignItems:'center', gap:12, flexWrap:'wrap'}}>
              <div>
                <div style={{fontWeight:700, fontSize:'0.98rem', color: isGovernmentBook ? '#1e40af' : 'var(--text)'}}>
                  🏛️ {t(lang, 'gov_book_label')}
                </div>
                <div style={{fontSize:'0.8rem', color:'var(--text-muted)', marginTop:2}}>
                  {isGovernmentBook ? t(lang, 'gov_book_toggle_on') : t(lang, 'gov_book_toggle_off')}
                </div>
              </div>
              <div
                onClick={() => {
                  setIsGovernmentBook(v => !v)
                  setCopyrightReport(null)
                }}
                style={{
                  display:'flex', alignItems:'center', gap:10, cursor:'pointer',
                  padding:'6px 12px', borderRadius:999,
                  background: isGovernmentBook ? '#dbeafe' : '#e2e8f0',
                }}
              >
                <div style={{width:40, height:22, borderRadius:11, background: isGovernmentBook ? '#2563eb' : '#94a3b8', position:'relative', transition:'background 0.2s'}}>
                  <div style={{width:18, height:18, borderRadius:'50%', background:'#fff', position:'absolute', top:2, left: isGovernmentBook ? 20 : 2, transition:'left 0.2s', boxShadow:'0 1px 3px rgba(0,0,0,0.3)'}} />
                </div>
                <span style={{fontSize:'0.82rem', fontWeight:700, color: isGovernmentBook ? '#1e40af' : '#475569'}}>
                  {isGovernmentBook ? 'ON' : 'OFF'}
                </span>
              </div>
            </div>

            {isGovernmentBook && (
              <div style={{marginTop:14, paddingTop:12, borderTop:'1px solid #bfdbfe'}}>
                <div className="form-group" style={{marginBottom:0}}>
                  <label className="form-label">{t(lang, 'gov_institution_label')}</label>
                  <input
                    name="gov_institution"
                    value={form.gov_institution}
                    onChange={change}
                    className="form-input"
                    placeholder={t(lang, 'gov_institution_ph')}
                  />
                </div>
              </div>
            )}
          </div>

          {/* ─── Mandatory Copyright & EIPA Documentation Section (skipped for Government books) ─── */}
          {!isGovernmentBook && (
          <div style={{background:'#f0f9ff', border:'2px solid #0ea5e9', borderRadius:10, padding:20, marginBottom:20}}>
            <div style={{display:'flex', justifyContent:'space-between', alignItems:'center', marginBottom:12}}>
              <div style={{fontWeight:700, fontSize:'1rem', color:'#0369a1'}}>
                🛡️ {t(lang, 'eipa_section_title')} (Required *)
              </div>
              {(form.eipa_doc_url || form.patent_url) && (
                <span style={{color:'#16a34a', fontSize:'0.8rem', fontWeight:700}}>✓ Copyright Document Attached</span>
              )}
            </div>

            {/* Upload Copyright File */}
            <div style={{display:'flex', gap:10, alignItems:'center', marginBottom:10}}>
              <label className="btn btn-outline btn-sm" style={{cursor:'pointer', margin:0, whiteSpace:'nowrap', borderColor:'#0284c7', color:'#0369a1'}}>
                📜 {copyrightDocUploading ? `Uploading (${copyrightDocProgress}%)` : 'Upload Copyright Certificate'}
                <input
                  type="file"
                  accept=".pdf,.png,.jpg,.jpeg,.doc,.docx"
                  onChange={handleCopyrightDocSelect}
                  style={{display:'none'}}
                  disabled={copyrightDocUploading}
                />
              </label>
              <span style={{fontSize:'0.82rem', color:'var(--text-muted)', overflow:'hidden', textOverflow:'ellipsis', whiteSpace:'nowrap'}}>
                {copyrightDocFile ? copyrightDocFile.name : 'PDF, Image, or Word Doc (Mandatory)'}
              </span>
            </div>
            {copyrightDocUploadError && (
              <div style={{color:'#dc2626', fontSize:'0.8rem', marginBottom:8}}>⚠️ {copyrightDocUploadError}</div>
            )}

            <div className="grid-2">
              <div className="form-group" style={{marginBottom:0}}>
                <label className="form-label">{t(lang, 'eipa_reg_number')}</label>
                <input
                  name="eipa_reg_number"
                  value={form.eipa_reg_number}
                  onChange={change}
                  className="form-input"
                  placeholder={t(lang, 'eipa_reg_placeholder')}
                />
              </div>
              <div className="form-group" style={{marginBottom:0}}>
                <label className="form-label">{t(lang, 'eipa_doc_url')} *</label>
                <input
                  name="eipa_doc_url"
                  value={form.eipa_doc_url}
                  onChange={change}
                  className="form-input"
                  placeholder="Upload above or paste certificate URL"
                  required
                />
              </div>
            </div>
            <div style={{fontSize:'0.78rem', color:'#0369a1', marginTop:8}}>
              💡 Don't have an EIPA certificate yet? Visit <a href="https://www.eipa.gov.et" target="_blank" rel="noopener noreferrer" style={{color:'#0369a1', fontWeight:700}}>www.eipa.gov.et ↗</a> to register your copyright.
            </div>
          </div>
          )}

          {/* ─── Copyright / Government Verification Pre-Flight Check Button ─── */}
          <button
            type="button"
            className="btn btn-outline"
            style={{width:'100%', justifyContent:'center', padding:'12px', marginBottom:12, border:'2px solid #0ea5e9', color:'#0369a1'}}
            onClick={handleCopyrightCheck}
            disabled={copyrightChecking || !form.title}
          >
            {copyrightChecking
              ? '🔍 Running Automated Content Check...'
              : isGovernmentBook
                ? t(lang, 'verify_gov_btn')
                : '🔍 Run Automated Content & Copyright Check'}
          </button>

          {/* ─── Automated Content Check Report ─── */}
          {copyrightReport && !copyrightReport.error && (
            <div style={{
              border: `2px solid ${copyrightReport.is_flagged ? '#eab308' : '#16a34a'}`,
              borderRadius: 10,
              padding: 16,
              marginBottom: 16,
              background: copyrightReport.is_flagged ? '#fefce8' : '#f0fdf4'
            }}>
              <div style={{fontWeight:700, fontSize:'1rem', marginBottom:12}}>
                🛡️ Automated Content &amp; Copyright Report
              </div>

              {/* Risk Score Meter */}
              <div style={{marginBottom:12}}>
                <div style={{display:'flex', justifyContent:'space-between', marginBottom:4}}>
                  <span style={{fontSize:'0.85rem', fontWeight:600}}>{t(lang, 'copyright_risk_score')}</span>
                  <span style={{fontWeight:700, color: riskColor(copyrightReport.copyright_score)}}>
                    {copyrightReport.copyright_score}%
                  </span>
                </div>
                <div style={{height:8, background:'#e5e7eb', borderRadius:999}}>
                  <div style={{
                    height:'100%',
                    width:`${copyrightReport.copyright_score}%`,
                    background: riskColor(copyrightReport.copyright_score),
                    borderRadius:999,
                    transition:'width 0.5s ease'
                  }} />
                </div>
              </div>

              {/* Status badges row */}
              <div style={{display:'flex', gap:8, flexWrap:'wrap', marginBottom:12}}>
                <span style={{
                  padding:'4px 10px', borderRadius:999, fontSize:'0.8rem', fontWeight:700,
                  background: copyrightReport.copyright_status === 'FLAGGED' ? '#fef9c3' : '#dcfce7',
                  color: copyrightReport.copyright_status === 'FLAGGED' ? '#854d0e' : '#166534',
                }}>
                  {copyrightReport.copyright_status === 'FLAGGED'
                    ? '🚩 Flagged — Will Queue for Admin Review'
                    : '⏳ Clean — Ready for Admin Pending Queue'}
                </span>
                {copyrightReport.manuscript_word_count > 0 && (
                  <span style={{padding:'4px 10px', borderRadius:999, fontSize:'0.78rem', fontWeight:600, background:'#eff6ff', color:'#1e40af'}}>
                    📄 {copyrightReport.manuscript_word_count} words · {copyrightReport.manuscript_pages || '?'} pages scanned
                  </span>
                )}
              </div>

              {/* 5 Automated Content Checks */}
              {copyrightReport.checks && (
                <div style={{display:'grid', gap:6, marginBottom:12}}>
                  {Object.entries(copyrightReport.checks).map(([key, chk]) => (
                    <div key={key} style={{
                      background:'rgba(255,255,255,0.75)',
                      border:`1px solid ${chk.status === 'FLAGGED' ? '#fca5a5' : '#bbf7d0'}`,
                      borderRadius:8,
                      padding:'8px 10px',
                      fontSize:'0.82rem',
                    }}>
                      <div style={{display:'flex', justifyContent:'space-between', alignItems:'center', fontWeight:700}}>
                        <span>{chk.label}</span>
                        <span style={{color: chk.status === 'FLAGGED' ? '#dc2626' : '#16a34a'}}>
                          {chk.status === 'FLAGGED' ? '🚩 FLAGGED' : '✅ PASS'}
                        </span>
                      </div>
                      {chk.findings?.length > 0 && (
                        <div style={{marginTop:4, color:'#7f1d1d', fontSize:'0.78rem'}}>
                          {chk.findings.join(' ')}
                        </div>
                      )}
                    </div>
                  ))}
                </div>
              )}

              {/* Similarity & Consistency scores */}
              <div style={{display:'grid', gridTemplateColumns:'repeat(auto-fit, minmax(120px, 1fr))', gap:8, marginBottom:12}}>
                <div style={{background:'rgba(0,0,0,0.04)', padding:'8px 10px', borderRadius:8}}>
                  <div style={{fontSize:'0.7rem', color:'#6b7280'}}>Manuscript Overlap</div>
                  <div style={{fontWeight:700, color: riskColor(copyrightReport.manuscript_similarity_pct || 0)}}>{copyrightReport.manuscript_similarity_pct || 0}%</div>
                </div>
                <div style={{background:'rgba(0,0,0,0.04)', padding:'8px 10px', borderRadius:8}}>
                  <div style={{fontSize:'0.7rem', color:'#6b7280'}}>{t(lang,'title_similarity')}</div>
                  <div style={{fontWeight:700, color: riskColor(copyrightReport.title_similarity_pct || 0)}}>{copyrightReport.title_similarity_pct || 0}%</div>
                </div>
                <div style={{background:'rgba(0,0,0,0.04)', padding:'8px 10px', borderRadius:8}}>
                  <div style={{fontSize:'0.7rem', color:'#6b7280'}}>{t(lang,'desc_similarity')}</div>
                  <div style={{fontWeight:700, color: riskColor(copyrightReport.description_similarity_pct || 0)}}>{copyrightReport.description_similarity_pct || 0}%</div>
                </div>
                {copyrightReport.title_content_match_pct !== undefined && (
                  <div style={{background:'rgba(0,0,0,0.04)', padding:'8px 10px', borderRadius:8}}>
                    <div style={{fontSize:'0.7rem', color:'#6b7280'}}>Title-Content Match</div>
                    <div style={{fontWeight:700, color: copyrightReport.title_content_match_pct < 34 ? '#dc2626' : '#16a34a'}}>{copyrightReport.title_content_match_pct}%</div>
                  </div>
                )}
                {copyrightReport.description_content_match_pct !== undefined && (
                  <div style={{background:'rgba(0,0,0,0.04)', padding:'8px 10px', borderRadius:8}}>
                    <div style={{fontSize:'0.7rem', color:'#6b7280'}}>Desc-Content Match</div>
                    <div style={{fontWeight:700, color: copyrightReport.description_content_match_pct < 25 ? '#dc2626' : '#16a34a'}}>{copyrightReport.description_content_match_pct}%</div>
                  </div>
                )}
              </div>

              {copyrightReport.matched_book && (
                <div style={{background:'rgba(0,0,0,0.04)', padding:'8px 12px', borderRadius:8, marginBottom:8}}>
                  <span style={{fontSize:'0.75rem', color:'#6b7280'}}>{t(lang,'matched_book')}: </span>
                  <strong>"{copyrightReport.matched_book.title}"</strong>
                  <span style={{fontSize:'0.75rem', color:'#6b7280'}}> by @{copyrightReport.matched_book.author}</span>
                </div>
              )}

              {copyrightReport.flag_reasons?.length > 0 && (
                <div>
                  <div style={{fontWeight:600, fontSize:'0.85rem', marginBottom:6}}>{t(lang,'flag_reasons_title')}:</div>
                  {copyrightReport.flag_reasons.map((r, i) => (
                    <div key={i} style={{fontSize:'0.82rem', color:'#374151', padding:'4px 0', borderBottom:'1px solid rgba(0,0,0,0.05)'}}>{r}</div>
                  ))}
                </div>
              )}
            </div>
          )}
          {copyrightReport?.error && (
            <div className="alert alert-error" style={{marginBottom:12}}>{copyrightReport.error}</div>
          )}

          <button
            className="btn btn-primary"
            style={{width:'100%', justifyContent:'center', padding:'14px'}}
            disabled={loading || !hasPayout}
          >
            {!hasPayout ? '⚠️ Payment Accounts Required to Submit' : loading ? t(lang, 'publishing') : '🚀 Submit Book for Automated Check & Admin Approval'}
          </button>
          {!hasPayout && (
            <p style={{textAlign:'center', color:'#b91c1c', fontSize:'0.85rem', marginTop:8}}>
              You must configure both your CBE Bank Account and Telebirr phone number before you can submit books.
            </p>
          )}
        </form>
      </div>
    </div>
  )
}

// ─── Revenue & Author Dashboard (Authors) ────────────────────────────────────
function RevenuePage() {
  const { lang } = useLang()
  const navigate = useNavigate()
  const location = useLocation()
  const initialTab = new URLSearchParams(location.search).get('tab') || 'transactions'
  const [activeTab, setActiveTab] = useState(initialTab) // 'transactions' | 'withdrawals' | 'submissions' | 'reviews' | 'payout' | 'settings'
  const [loading, setLoading] = useState(true)

  // Data states
  const [myBooks, setMyBooks] = useState([])
  const [bookSales, setBookSales] = useState([])
  const [transactionsData, setTransactionsData] = useState({ transactions: [], summary: {} })
  const [reviewsData, setReviewsData] = useState({ books: [], total: 0 })
  const [payoutSettings, setPayoutSettings] = useState({ cbe_account: '', telebirr_phone: '' })
  const [marketPolicy, setMarketPolicy] = useState({ max_book_price: 500, tax_rate_pct: 15 })
  const [withdrawData, setWithdrawData] = useState({
    balance: { total_earned: 0, paid_total: 0, pending_total: 0, available_balance: 0 },
    withdrawals: [],
  })
  const [withdrawChannel, setWithdrawChannel] = useState('TELEBIRR')
  const [withdrawAmount, setWithdrawAmount] = useState('')
  const [withdrawSubmitting, setWithdrawSubmitting] = useState(false)
  const [withdrawNotice, setWithdrawNotice] = useState(null)

  // Form states for payout settings
  const [cbeInput, setCbeInput] = useState('')
  const [telebirrInput, setTelebirrInput] = useState('')
  const [savingSettings, setSavingSettings] = useState(false)
  const [settingsNotice, setSettingsNotice] = useState(null)

  // Reply states
  const [replyOpen, setReplyOpen] = useState({})
  const [replyTexts, setReplyTexts] = useState({})
  const [replyLoading, setReplyLoading] = useState({})

  const loadAllData = async () => {
    setLoading(true)
    try {
      const [revRows, txns, revs, settings, policy, authorBooks, wData] = await Promise.all([
        purchasesApi.getRevenue().catch(() => []),
        authorApi.getTransactions().catch(() => ({ transactions: [], summary: {} })),
        authorApi.getReviews().catch(() => ({ books: [], total: 0 })),
        authorApi.getPaymentSettings().catch(() => ({ cbe_account: '', telebirr_phone: '' })),
        booksApi.getMarketPolicy().catch(() => ({ max_book_price: 500, tax_rate_pct: 15 })),
        authorApi.getBooks().catch(() => []),
        authorApi.getWithdrawals().catch((err) => {
          setWithdrawNotice({
            type: 'error',
            text: `❌ Could not load withdrawal balance (${err.response?.data?.message || err.message}). Please ensure the backend server is restarted.`,
          })
          return {
            balance: { total_earned: 0, paid_total: 0, pending_total: 0, available_balance: 0 },
            withdrawals: [],
          }
        }),
      ])
      setBookSales(revRows || [])
      setTransactionsData(txns || { transactions: [], summary: {} })
      setReviewsData(revs || { books: [], total: 0 })
      setPayoutSettings(settings || { cbe_account: '', telebirr_phone: '' })
      setMarketPolicy(policy || { max_book_price: 500, tax_rate_pct: 15 })
      setMyBooks(authorBooks || [])
      setWithdrawData(wData || { balance: { total_earned: 0, paid_total: 0, pending_total: 0, available_balance: 0 }, withdrawals: [] })
      setCbeInput(settings?.cbe_account || '')
      setTelebirrInput(settings?.telebirr_phone || '')
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    loadAllData()
  }, [])

  const handleRequestWithdrawal = async (e) => {
    e.preventDefault()
    setWithdrawNotice(null)
    const amt = parseFloat(withdrawAmount)
    if (isNaN(amt) || amt < 1) {
      setWithdrawNotice({ type: 'error', text: '❌ Minimum withdrawal is 1.00 ETB.' })
      return
    }
    setWithdrawSubmitting(true)
    try {
      const res = await authorApi.requestWithdrawal({ amount: amt, channel: withdrawChannel })
      setWithdrawNotice({ type: 'success', text: '✅ ' + (res.message || 'Withdrawal request submitted!') })
      setWithdrawAmount('')
      await loadAllData()
    } catch (err) {
      setWithdrawNotice({ type: 'error', text: '❌ ' + (err.response?.data?.message || 'Withdrawal request failed') })
    } finally {
      setWithdrawSubmitting(false)
    }
  }

  // Save CBE / Telebirr Payment Accounts
  const handleSaveSettings = async (e) => {
    e.preventDefault()
    setSettingsNotice(null)
    setSavingSettings(true)
    try {
      const res = await authorApi.savePaymentSettings({
        cbe_account: cbeInput.trim(),
        telebirr_phone: telebirrInput.trim(),
      })
      setPayoutSettings(res.settings || { cbe_account: cbeInput.trim(), telebirr_phone: telebirrInput.trim() })
      setSettingsNotice({ type: 'success', text: '✅ ' + (res.message || 'Payment accounts saved successfully!') })
    } catch (err) {
      setSettingsNotice({ type: 'error', text: '❌ ' + (err.response?.data?.message || 'Failed to save payment accounts') })
    } finally {
      setSavingSettings(false)
    }
  }

  // Submit reply to a reader review
  const handleSendReply = async (reviewId) => {
    const text = replyTexts[reviewId]?.trim()
    if (!text) return
    setReplyLoading(prev => ({ ...prev, [reviewId]: true }))
    try {
      const res = await authorApi.replyToReview(reviewId, text)
      // Update reviews data locally
      setReviewsData(prev => ({
        ...prev,
        books: prev.books.map(b => ({
          ...b,
          reviews: b.reviews.map(r => r.id === reviewId ? { ...r, reply: res.reply.reply, replied_at: res.reply.created_at } : r)
        }))
      }))
      setReplyOpen(prev => ({ ...prev, [reviewId]: false }))
      setReplyTexts(prev => ({ ...prev, [reviewId]: '' }))
    } catch (err) {
      alert(err.response?.data?.message || 'Failed to post reply')
    } finally {
      setReplyLoading(prev => ({ ...prev, [reviewId]: false }))
    }
  }

  const summary = transactionsData.summary || {}
  const transactions = transactionsData.transactions || []
  const hasConfiguredPayout = Boolean(payoutSettings.cbe_account || payoutSettings.telebirr_phone)
  const allRatings = (reviewsData.books || []).flatMap(b => (b.reviews || []).map(r => Number(r.rating || 0)).filter(n => n > 0))
  const avgRating = allRatings.length ? (allRatings.reduce((a, b) => a + b, 0) / allRatings.length).toFixed(1) : '—'

  return (
    <div className="page container author-dashboard">
      {/* Header */}
      <div className="section-header">
        <div>
          <div className="section-title">{t(lang, 'revenue_title')}</div>
          <div className="section-subtitle">{t(lang, 'revenue_subtitle')}</div>
        </div>
        <div style={{display:'flex', gap:8, flexWrap:'wrap'}}>
          <button
            className="btn btn-primary btn-sm"
            style={{background:'#15803d', borderColor:'#15803d'}}
            onClick={() => setActiveTab('withdrawals')}
          >
            💸 Withdraw ({parseFloat(withdrawData.balance?.available_balance || 0).toFixed(0)} ETB)
          </button>
          <button className="btn btn-primary btn-sm" onClick={() => navigate('/publish')}>
            📄 + Publish PDF Book
          </button>
          <button className="btn btn-outline btn-sm" onClick={() => navigate('/ai-assistant')}>
            🤖 AI Editor, Translator &amp; 3 Covers
          </button>
          <button className="btn btn-outline btn-sm" onClick={loadAllData}>
            {t(lang, 'refresh')}
          </button>
        </div>
      </div>

      {/* Quick Author Policy & Rating Bar */}
      <div className="author-policy-bar">
        <div className="card" style={{borderLeft:'4px solid var(--primary)'}}>
          <div>
            <div style={{fontSize:'0.7rem', color:'var(--text-muted)', fontWeight:700, letterSpacing:'0.04em'}}>MARKET PRICE CAP</div>
            <div style={{fontSize:'0.95rem', fontWeight:800, color:'var(--primary)'}}>
              Max {parseFloat(marketPolicy.max_book_price || 500).toFixed(0)} ETB (+{parseFloat(marketPolicy.tax_rate_pct || 15).toFixed(0)}% Tax)
            </div>
          </div>
          <span style={{fontSize:'1.2rem'}}>🏷️</span>
        </div>
        <div className="card" style={{borderLeft:'4px solid #f59e0b'}}>
          <div>
            <div style={{fontSize:'0.7rem', color:'var(--text-muted)', fontWeight:700, letterSpacing:'0.04em'}}>READER RATINGS</div>
            <div style={{fontSize:'0.95rem', fontWeight:800, color:'#b45309'}}>
              {avgRating === '—' ? 'No ratings yet' : `★ ${avgRating} / 5.0`} ({reviewsData.total || 0})
            </div>
          </div>
          <button type="button" className="btn btn-outline btn-sm" onClick={() => setActiveTab('reviews')}>
            View
          </button>
        </div>
      </div>

      {/* Payout Missing Warning Banner */}
      {!hasConfiguredPayout && !loading && (
        <div className="alert alert-warning" style={{display:'flex', alignItems:'center', justifyContent:'space-between', marginBottom: 24, gap: 12}}>
          <div style={{display:'flex', alignItems:'center', gap: 10}}>
            <span style={{fontSize:'1.4rem'}}>⚠️</span>
            <span>{t(lang, 'payout_missing_alert')}</span>
          </div>
          <button
            className="btn btn-primary btn-sm"
            style={{whiteSpace:'nowrap'}}
            onClick={() => setActiveTab('payout')}
          >
            {t(lang, 'tab_payout_settings')} →
          </button>
        </div>
      )}

      {/* Navigation Tabs */}
      <div className="admin-tabs">
        <button
          className={`admin-tab ${activeTab === 'transactions' ? 'active' : ''}`}
          onClick={() => setActiveTab('transactions')}
        >
          {t(lang, 'tab_transactions')}
          <span className="admin-tab-count">{transactions.length}</span>
        </button>
        <button
          className={`admin-tab ${activeTab === 'withdrawals' ? 'active' : ''}`}
          onClick={() => setActiveTab('withdrawals')}
        >
          💸 Withdrawals
          <span className="admin-tab-count" style={{background:'#16a34a', color:'white'}}>
            {parseFloat(withdrawData.balance?.available_balance || 0).toFixed(0)} ETB
          </span>
        </button>
        <button
          className={`admin-tab ${activeTab === 'submissions' ? 'active' : ''}`}
          onClick={() => setActiveTab('submissions')}
        >
          📚 My Submissions
          <span className="admin-tab-count">{myBooks.length}</span>
        </button>
        <button
          className={`admin-tab ${activeTab === 'reviews' ? 'active' : ''}`}
          onClick={() => setActiveTab('reviews')}
        >
          {t(lang, 'tab_reviews')}
          <span className="admin-tab-count">{reviewsData.total || 0}</span>
        </button>
        <button
          className={`admin-tab ${activeTab === 'payout' ? 'active' : ''}`}
          onClick={() => setActiveTab('payout')}
        >
          {t(lang, 'tab_payout_settings')}
          {hasConfiguredPayout ? (
            <span className="admin-tab-count" style={{background:'#16a34a', color:'white'}}>✓</span>
          ) : (
            <span className="admin-tab-count" style={{background:'#f59e0b', color:'white'}}>!</span>
          )}
        </button>
        <button
          className={`admin-tab ${activeTab === 'settings' ? 'active' : ''}`}
          onClick={() => setActiveTab('settings')}
        >
          ⚙️ Settings
        </button>
      </div>

      {/* ─── TAB 1: TRANSACTIONS & SALES ────────────────────────────────────── */}
      {activeTab === 'transactions' && (
        <div>
          {/* Summary Stat Cards */}
          <div className="stats-grid">
            <div className="card stat-card">
              <div className="stat-value" style={{color:'var(--accent)'}}>
                {loading ? '...' : `${summary.total_revenue || '0.00'} ETB`}
              </div>
              <div className="stat-label">{t(lang, 'total_revenue')}</div>
            </div>
            <div className="card stat-card" style={{borderLeft: '4px solid #16a34a'}}>
              <div className="stat-value" style={{color:'#16a34a'}}>
                {loading ? '...' : `${summary.author_earnings || '0.00'} ETB`}
              </div>
              <div className="stat-label">{t(lang, 'author_earnings')}</div>
            </div>
            <div className="card stat-card" style={{borderLeft: '4px solid #e11d48'}}>
              <div className="stat-value" style={{color:'#e11d48'}}>
                {loading ? '...' : `${summary.admin_commission || '0.00'} ETB`}
              </div>
              <div className="stat-label">{t(lang, 'admin_commission')}</div>
            </div>
            <div className="card stat-card">
              <div className="stat-value" style={{color:'var(--primary)'}}>
                {loading ? '...' : (summary.total_sales || 0)}
              </div>
              <div className="stat-label">{t(lang, 'total_sales')}</div>
            </div>
          </div>

          {/* Commission policy notice */}
          <div style={{
            background:'linear-gradient(135deg, #f0fdf4 0%, #ecfeff 100%)',
            border:'1px solid #86efac',
            borderRadius:10,
            padding:'14px 18px',
            marginBottom:24,
            fontSize:'0.9rem',
            color:'#14532d',
            display:'flex',
            alignItems:'center',
            gap:10
          }}>
            <span style={{fontSize:'1.3rem'}}>ℹ️</span>
            <span>
              <strong>Ethiopian Payout Guarantee:</strong> For every book sold, <strong>93%</strong> is credited to your registered CBE Birr or Telebirr account. GETSE retains a <strong>7%</strong> platform operational fee.
            </span>
          </div>

          {/* Detailed Transactions List */}
          <div className="card" style={{marginBottom: 32}}>
            <h3 style={{fontSize:'1.1rem', marginBottom: 16, color:'var(--primary)'}}>
              📋 Individual Sale Transactions ({transactions.length})
            </h3>
            {loading ? (
              <div className="loading"><div className="spinner" /></div>
            ) : transactions.length === 0 ? (
              <div className="alert alert-warning">{t(lang, 'no_transactions_yet')}</div>
            ) : (
              <div style={{overflowX:'auto'}}>
                <table className="table">
                  <thead>
                    <tr>
                      <th>{t(lang, 'book')}</th>
                      <th>{t(lang, 'buyer')}</th>
                      <th>{t(lang, 'date')}</th>
                      <th>{t(lang, 'provider')}</th>
                      <th>{t(lang, 'amount')}</th>
                      <th style={{color:'#16a34a'}}>{t(lang, 'author_earnings')}</th>
                      <th style={{color:'#e11d48'}}>{t(lang, 'admin_commission')}</th>
                      <th>Ref ID</th>
                    </tr>
                  </thead>
                  <tbody>
                    {transactions.map((tRow) => (
                      <tr key={tRow.id || tRow.transaction_ref}>
                        <td><strong>{tRow.book_title}</strong></td>
                        <td>{tRow.buyer_name}</td>
                        <td style={{fontSize:'0.85rem', color:'var(--text-muted)'}}>
                          {tRow.sale_date ? new Date(tRow.sale_date).toLocaleDateString() : '-'}
                        </td>
                        <td>
                          <span className={`badge ${tRow.provider?.includes('TELE') ? 'badge-blue' : 'badge-green'}`}>
                            {tRow.provider}
                          </span>
                        </td>
                        <td><strong>{parseFloat(tRow.price || 0).toFixed(2)} ETB</strong></td>
                        <td>
                          <strong style={{color:'#16a34a'}}>
                            +{parseFloat(tRow.author_amount || tRow.price * 0.93).toFixed(2)} ETB
                          </strong>
                        </td>
                        <td>
                          <span style={{color:'#e11d48', fontSize:'0.88rem'}}>
                            -{parseFloat(tRow.admin_amount || tRow.price * 0.07).toFixed(2)} ETB
                          </span>
                        </td>
                        <td>
                          <code style={{fontSize:'0.78rem', background:'rgba(0,0,0,0.04)', padding:'2px 6px', borderRadius:4}}>
                            {tRow.transaction_ref}
                          </code>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>

          {/* Book Catalog Performance Summary */}
          {bookSales.length > 0 && (
            <div className="card">
              <h3 style={{fontSize:'1.1rem', marginBottom: 16, color:'var(--primary)'}}>
                📚 Book Performance Summary
              </h3>
              <div style={{overflowX:'auto'}}>
                <table className="table">
                  <thead>
                    <tr>
                      <th>{t(lang, 'book_title')}</th>
                      <th>{t(lang, 'total_sales')}</th>
                      <th>Gross Revenue</th>
                      <th>Estimated Net (93%)</th>
                    </tr>
                  </thead>
                  <tbody>
                    {bookSales.map((bRow, i) => {
                      const gross = parseFloat(bRow.total_revenue || 0)
                      const net = (gross * 0.93).toFixed(2)
                      return (
                        <tr key={i}>
                          <td><strong>{bRow.title}</strong></td>
                          <td><span className="badge badge-green">{bRow.total_sales} {t(lang, 'sold')}</span></td>
                          <td><strong>{gross.toFixed(2)} ETB</strong></td>
                          <td><strong style={{color:'#16a34a'}}>{net} ETB</strong></td>
                        </tr>
                      )
                    })}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </div>
      )}

      {/* ─── TAB: AUTHOR SUBMISSIONS & REVIEW STATUS ────────────────────────── */}
      {activeTab === 'submissions' && (
        <div className="card">
          <div style={{display:'flex', justifyContent:'space-between', alignItems:'center', marginBottom:16, flexWrap:'wrap', gap:10}}>
            <div>
              <h3 style={{margin:0, color:'var(--primary)'}}>📚 My Submitted Books &amp; Moderation Status</h3>
              <div style={{fontSize:'0.84rem', color:'var(--text-muted)', marginTop:2}}>
                Books undergo automated content checking and remain Pending until approved by an Admin.
              </div>
            </div>
            <button className="btn btn-primary btn-sm" onClick={() => navigate('/publish')}>+ Submit New Book</button>
          </div>
          {myBooks.length === 0 ? (
            <div className="alert alert-warning">You have not submitted any books yet.</div>
          ) : (
            <div style={{overflowX:'auto'}}>
              <table className="table">
                <thead>
                  <tr>
                    <th>Book</th>
                    <th>Price</th>
                    <th>Moderation Status</th>
                    <th>Content Risk</th>
                    <th>Admin Feedback</th>
                  </tr>
                </thead>
                <tbody>
                  {myBooks.map(bk => {
                    const st = bk.copyright_status || 'APPROVED'
                    const badgeStyle = st === 'APPROVED'
                      ? { bg:'#dcfce7', color:'#166534', label:'✅ APPROVED & LIVE' }
                      : st === 'FLAGGED'
                        ? { bg:'#fef9c3', color:'#854d0e', label:'🚩 FLAGGED (Pending Review)' }
                        : st === 'PENDING'
                          ? { bg:'#dbeafe', color:'#1e40af', label:'⏳ PENDING APPROVAL' }
                          : { bg:'#fee2e2', color:'#991b1b', label:'🚫 BLOCKED' }
                    const reasons = bk.copyright_details?.flag_reasons || []
                    return (
                      <tr key={bk.id}>
                        <td>
                          <strong>{bk.title}</strong>
                          <div style={{fontSize:'0.75rem', color:'var(--text-muted)'}}>{bk.language} · {bk.genre || 'General'}</div>
                        </td>
                        <td><strong>{bk.is_free ? 'Free' : `${bk.price} ETB`}</strong></td>
                        <td>
                          <span style={{padding:'4px 10px', borderRadius:999, fontSize:'0.74rem', fontWeight:700, background:badgeStyle.bg, color:badgeStyle.color}}>
                            {badgeStyle.label}
                          </span>
                        </td>
                        <td><strong>{parseFloat(bk.copyright_score || 0).toFixed(0)}%</strong></td>
                        <td style={{fontSize:'0.8rem', color:'var(--text-muted)', maxWidth:280}}>
                          {bk.admin_review_notes
                            ? <div><strong>Admin:</strong> {bk.admin_review_notes}</div>
                            : reasons.length > 0
                              ? reasons[0]
                              : st === 'PENDING'
                                ? 'Automated checks passed — awaiting admin approval.'
                                : '—'}
                        </td>
                      </tr>
                    )
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {/* ─── TAB 2: READER FEEDBACK & REPLIES ───────────────────────────────── */}
      {activeTab === 'reviews' && (
        <div>
          {loading ? (
            <div className="loading"><div className="spinner" /></div>
          ) : reviewsData.books.length === 0 ? (
            <div className="card" style={{textAlign:'center', padding:'48px 20px'}}>
              <div style={{fontSize:'3rem', marginBottom:12}}>💬</div>
              <h3>{t(lang, 'no_reviews_yet')}</h3>
              <p style={{color:'var(--text-muted)', marginTop:8}}>
                When readers purchase, read, and rate your books on the mobile app, their feedback and star ratings will show up here. You can reply directly to each reader!
              </p>
            </div>
          ) : (
            reviewsData.books.map((bGroup) => {
              const avgRating = bGroup.reviews.length > 0
                ? (bGroup.reviews.reduce((s, r) => s + r.rating, 0) / bGroup.reviews.length).toFixed(1)
                : '0.0'

              return (
                <div key={bGroup.book_id} className="card" style={{marginBottom: 24}}>
                  <div style={{display:'flex', justifyContent:'space-between', alignItems:'center', borderBottom:'1px solid var(--border)', paddingBottom:14, marginBottom:18}}>
                    <div>
                      <h3 style={{color:'var(--primary)', margin:0, fontSize:'1.2rem'}}>
                        📖 {bGroup.book_title}
                      </h3>
                      <div style={{fontSize:'0.88rem', color:'var(--text-muted)', marginTop:4}}>
                        {bGroup.reviews.length} {bGroup.reviews.length === 1 ? 'Review' : 'Reviews'}
                      </div>
                    </div>
                    <div style={{display:'flex', alignItems:'center', gap:6, background:'#fef3c7', padding:'6px 14px', borderRadius:20}}>
                      <span style={{fontSize:'1.1rem', color:'#f59e0b'}}>★</span>
                      <strong style={{fontSize:'1.05rem', color:'#92400e'}}>{avgRating}</strong>
                      <span style={{fontSize:'0.82rem', color:'#b45309'}}>/ 5.0</span>
                    </div>
                  </div>

                  {/* Reviews list for this book */}
                  <div style={{display:'flex', flexDirection:'column', gap:16}}>
                    {bGroup.reviews.map((rev) => (
                      <div
                        key={rev.id}
                        style={{
                          background:'rgba(0,0,0,0.02)',
                          border:'1px solid var(--border)',
                          borderRadius:10,
                          padding:16
                        }}
                      >
                        <div style={{display:'flex', justifyContent:'space-between', alignItems:'flex-start', marginBottom:8}}>
                          <div style={{display:'flex', alignItems:'center', gap:8}}>
                            <div style={{
                              width:32, height:32, borderRadius:'50%', background:'var(--primary)', color:'white',
                              display:'flex', alignItems:'center', justifyContent:'center', fontWeight:700, fontSize:'0.85rem'
                            }}>
                              {rev.reader_name?.substring(0, 1).toUpperCase()}
                            </div>
                            <div>
                              <strong style={{fontSize:'0.95rem'}}>{rev.reader_name}</strong>
                              <span className="badge badge-green" style={{marginLeft:8, fontSize:'0.72rem'}}>
                                Verified Reader
                              </span>
                            </div>
                          </div>

                          <div style={{textAlign:'right'}}>
                            <div style={{color:'#f59e0b', fontSize:'0.95rem'}}>
                              {'★'.repeat(rev.rating)}{'☆'.repeat(5 - rev.rating)}
                            </div>
                            <div style={{fontSize:'0.75rem', color:'var(--text-muted)', marginTop:2}}>
                              {rev.created_at ? new Date(rev.created_at).toLocaleDateString() : ''}
                            </div>
                          </div>
                        </div>

                        {/* Comment text */}
                        <p style={{margin:'10px 0 12px', fontSize:'0.92rem', lineHeight:1.5, color:'var(--text)'}}>
                          "{rev.comment}"
                        </p>

                        {/* Existing Author Reply */}
                        {rev.reply && (
                          <div style={{
                            background:'rgba(22, 163, 74, 0.08)',
                            borderLeft:'3px solid #16a34a',
                            borderRadius:6,
                            padding:'10px 14px',
                            marginTop:10,
                            marginBottom:8
                          }}>
                            <div style={{display:'flex', justifyContent:'space-between', alignItems:'center', marginBottom:4}}>
                              <strong style={{fontSize:'0.82rem', color:'#15803d', display:'flex', alignItems:'center', gap:5}}>
                                ✍️ {t(lang, 'author_replied')}
                              </strong>
                              <span style={{fontSize:'0.72rem', color:'var(--text-muted)'}}>
                                {rev.replied_at ? new Date(rev.replied_at).toLocaleDateString() : ''}
                              </span>
                            </div>
                            <p style={{margin:0, fontSize:'0.88rem', color:'#14532d', lineHeight:1.5}}>
                              {rev.reply}
                            </p>
                          </div>
                        )}

                        {/* Reply Action */}
                        {!replyOpen[rev.id] ? (
                          <div style={{marginTop:8}}>
                            <button
                              className="btn btn-outline btn-sm"
                              style={{fontSize:'0.8rem', padding:'4px 10px'}}
                              onClick={() => {
                                setReplyOpen(prev => ({ ...prev, [rev.id]: true }))
                                setReplyTexts(prev => ({ ...prev, [rev.id]: rev.reply || '' }))
                              }}
                            >
                              {rev.reply ? '✏️ Edit Reply' : `💬 ${t(lang, 'reply_to_reader')}`}
                            </button>
                          </div>
                        ) : (
                          <div style={{marginTop:12, background:'white', padding:12, borderRadius:8, border:'1px solid var(--border)'}}>
                            <label style={{display:'block', fontSize:'0.82rem', fontWeight:600, marginBottom:6, color:'var(--primary)'}}>
                              {t(lang, 'write_reply_ph')}
                            </label>
                            <textarea
                              rows={3}
                              className="form-control"
                              value={replyTexts[rev.id] || ''}
                              onChange={(e) => setReplyTexts(prev => ({ ...prev, [rev.id]: e.target.value }))}
                              placeholder="Thank the reader, clarify a plot point, or address their feedback..."
                              style={{width:'100%', resize:'vertical', marginBottom:8, fontSize:'0.88rem'}}
                            />
                            <div style={{display:'flex', gap:8, justifyContent:'flex-end'}}>
                              <button
                                className="btn btn-outline btn-sm"
                                onClick={() => setReplyOpen(prev => ({ ...prev, [rev.id]: false }))}
                                disabled={replyLoading[rev.id]}
                              >
                                {t(lang, 'cancel')}
                              </button>
                              <button
                                className="btn btn-primary btn-sm"
                                onClick={() => handleSendReply(rev.id)}
                                disabled={replyLoading[rev.id] || !replyTexts[rev.id]?.trim()}
                              >
                                {replyLoading[rev.id] ? 'Sending...' : t(lang, 'send_reply_btn')}
                              </button>
                            </div>
                          </div>
                        )}
                      </div>
                    ))}
                  </div>
                </div>
              )
            })
          )}
        </div>
      )}

      {/* ─── TAB 2: WITHDRAW AUTHOR ROYALTIES ──────────────────────────────── */}
      {activeTab === 'withdrawals' && (
        <div style={{maxWidth: 760, margin:'0 auto'}}>
          <div className="card">
            <h3 style={{fontSize:'1.25rem', marginBottom: 18, color:'var(--primary)'}}>
              💸 Withdraw Author Royalties
            </h3>

            {!hasConfiguredPayout && (
              <div className="alert alert-warning" style={{marginBottom:16, display:'flex', justifyContent:'space-between', alignItems:'center', gap:10, flexWrap:'wrap'}}>
                <span>⚠️ Set up your CBE Bank Account and Telebirr phone before requesting a withdrawal.</span>
                <button type="button" className="btn btn-primary btn-sm" onClick={() => setActiveTab('payout')}>
                  Set Accounts →
                </button>
              </div>
            )}

            <div style={{display:'grid', gridTemplateColumns:'repeat(auto-fit, minmax(160px, 1fr))', gap:12, marginBottom:20}}>
              <div style={{padding:14, borderRadius:10, background:'#f0fdf4', border:'1px solid #86efac'}}>
                <div style={{fontSize:'0.75rem', fontWeight:700, color:'#166534'}}>AVAILABLE TO WITHDRAW</div>
                <div style={{fontSize:'1.35rem', fontWeight:900, color:'#15803d', marginTop:4}}>
                  {parseFloat(withdrawData.balance?.available_balance || 0).toFixed(2)} ETB
                </div>
              </div>
              <div style={{padding:14, borderRadius:10, background:'#fef9c3', border:'1px solid #fde047'}}>
                <div style={{fontSize:'0.75rem', fontWeight:700, color:'#854d0e'}}>PENDING REQUESTS</div>
                <div style={{fontSize:'1.35rem', fontWeight:900, color:'#a16207', marginTop:4}}>
                  {parseFloat(withdrawData.balance?.pending_total || 0).toFixed(2)} ETB
                </div>
              </div>
              <div style={{padding:14, borderRadius:10, background:'#eff6ff', border:'1px solid #bfdbfe'}}>
                <div style={{fontSize:'0.75rem', fontWeight:700, color:'#1e40af'}}>TOTAL PAID OUT</div>
                <div style={{fontSize:'1.35rem', fontWeight:900, color:'#1d4ed8', marginTop:4}}>
                  {parseFloat(withdrawData.balance?.paid_total || 0).toFixed(2)} ETB
                </div>
              </div>
            </div>

            {withdrawNotice && (
              <div className={`alert ${withdrawNotice.type === 'success' ? 'alert-success' : 'alert-error'}`} style={{marginBottom:16}}>
                {withdrawNotice.text}
              </div>
            )}

            <form onSubmit={handleRequestWithdrawal} style={{display:'grid', gap:14}}>
              <div style={{display:'grid', gridTemplateColumns:'1fr 1fr', gap:10}}>
                <button
                  type="button"
                  onClick={() => setWithdrawChannel('TELEBIRR')}
                  className={`payment-option ${withdrawChannel === 'TELEBIRR' ? 'selected' : ''}`}
                >
                  <span>📱</span>
                  <span>Telebirr ({payoutSettings.telebirr_phone || 'Not set'})</span>
                </button>
                <button
                  type="button"
                  onClick={() => setWithdrawChannel('CBE')}
                  className={`payment-option ${withdrawChannel === 'CBE' ? 'selected' : ''}`}
                >
                  <span>🏦</span>
                  <span>CBE ({payoutSettings.cbe_account || 'Not set'})</span>
                </button>
              </div>
              <div className="withdraw-form-row">
                <div className="form-group" style={{flex:1, marginBottom:0}}>
                  <label className="form-label">Amount to Withdraw (ETB)</label>
                  <input
                    type="number"
                    min="1"
                    step="0.01"
                    max={withdrawData.balance?.available_balance || undefined}
                    className="form-input"
                    value={withdrawAmount}
                    onChange={e => setWithdrawAmount(e.target.value)}
                    placeholder={`Max ${parseFloat(withdrawData.balance?.available_balance || 0).toFixed(2)} ETB`}
                    required
                  />
                </div>
                <button
                  type="button"
                  className="btn btn-outline btn-sm"
                  style={{height:42}}
                  onClick={() => setWithdrawAmount(String(withdrawData.balance?.available_balance || 0))}
                  disabled={(withdrawData.balance?.available_balance || 0) < 1}
                >
                  Max
                </button>
                <button
                  type="submit"
                  className="btn btn-primary"
                  style={{height:42}}
                  disabled={withdrawSubmitting || (withdrawData.balance?.available_balance || 0) < 1}
                >
                  {withdrawSubmitting ? 'Submitting...' : '💸 Request Withdrawal'}
                </button>
              </div>
            </form>

            {(withdrawData.withdrawals || []).length > 0 && (
              <div style={{marginTop:22}}>
                <h4 style={{fontSize:'0.95rem', marginBottom:10, color:'var(--primary)'}}>Withdrawal History</h4>
                <div className="table-responsive">
                  <table className="table">
                    <thead>
                      <tr>
                        <th>Date</th>
                        <th>Channel</th>
                        <th>Account</th>
                        <th>Amount</th>
                        <th>Status</th>
                        <th>Ref / Note</th>
                      </tr>
                    </thead>
                    <tbody>
                      {withdrawData.withdrawals.map(w => (
                        <tr key={w.id}>
                          <td style={{fontSize:'0.82rem', color:'var(--text-muted)'}}>{new Date(w.created_at).toLocaleDateString()}</td>
                          <td><strong>{w.channel}</strong></td>
                          <td><code>{w.account_number}</code></td>
                          <td><strong>{parseFloat(w.amount).toFixed(2)} ETB</strong></td>
                          <td>
                            <span style={{
                              padding:'3px 8px', borderRadius:999, fontSize:'0.72rem', fontWeight:700,
                              background: w.status === 'PAID' ? '#dcfce7' : w.status === 'REJECTED' ? '#fee2e2' : '#fef9c3',
                              color: w.status === 'PAID' ? '#166534' : w.status === 'REJECTED' ? '#991b1b' : '#854d0e',
                            }}>
                              {w.status}
                            </span>
                          </td>
                          <td style={{fontSize:'0.78rem', color:'var(--text-muted)'}}>
                            {w.payout_ref && <div><code>{w.payout_ref}</code></div>}
                            {w.admin_note && <div>{w.admin_note}</div>}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            )}
          </div>
        </div>
      )}

      {/* ─── TAB 3: PAYMENT & PAYOUT SETTINGS ──────────────────────────────── */}
      {activeTab === 'payout' && (
        <div style={{maxWidth: 720, margin:'0 auto'}}>
          <div className="card">
            <h3 style={{fontSize:'1.25rem', marginBottom: 20, color:'var(--primary)'}}>
              ⚙️ {t(lang, 'tab_payout_settings')}
            </h3>

            {settingsNotice && (
              <div className={`alert ${settingsNotice.type === 'success' ? 'alert-success' : 'alert-error'}`} style={{marginBottom: 20}}>
                {settingsNotice.text}
              </div>
            )}

            <form onSubmit={handleSaveSettings}>
              {/* CBE Birr Account */}
              <div style={{
                border:'1.5px solid #6B2D82',
                borderRadius:12,
                padding:20,
                marginBottom:20,
                background:'linear-gradient(135deg, rgba(107,45,130,0.03) 0%, rgba(107,45,130,0.08) 100%)'
              }}>
                <div style={{display:'flex', alignItems:'center', gap:10, marginBottom:10}}>
                  <div style={{
                    width:36, height:36, borderRadius:8, background:'#6B2D82', color:'white',
                    display:'flex', alignItems:'center', justifyContent:'center', fontSize:'1.2rem'
                  }}>
                    🏦
                  </div>
                  <div>
                    <strong style={{color:'#6B2D82', fontSize:'1rem'}}>Commercial Bank of Ethiopia (CBE)</strong>
                    <div style={{fontSize:'0.8rem', color:'var(--text-muted)'}}>CBE Birr & Direct Account Transfers</div>
                  </div>
                </div>

                <div className="form-group" style={{marginBottom:0}}>
                  <label style={{fontSize:'0.88rem', fontWeight:600}}>
                    {t(lang, 'cbe_account_label')}
                  </label>
                  <input
                    type="text"
                    className="form-control"
                    value={cbeInput}
                    onChange={(e) => setCbeInput(e.target.value)}
                    placeholder="e.g. 1000123456789 (13 digits)"
                    maxLength={20}
                    style={{letterSpacing:1, fontFamily:'monospace', fontSize:'1rem'}}
                  />
                  <div style={{fontSize:'0.78rem', color:'var(--text-muted)', marginTop:4}}>
                    Used to deposit your 93% share when readers purchase via CBE Birr or Bank Transfer.
                  </div>
                </div>
              </div>

              {/* Telebirr Mobile Number */}
              <div style={{
                border:'1.5px solid #0072CE',
                borderRadius:12,
                padding:20,
                marginBottom:24,
                background:'linear-gradient(135deg, rgba(0,114,206,0.03) 0%, rgba(0,114,206,0.08) 100%)'
              }}>
                <div style={{display:'flex', alignItems:'center', gap:10, marginBottom:10}}>
                  <div style={{
                    width:36, height:36, borderRadius:8, background:'#0072CE', color:'white',
                    display:'flex', alignItems:'center', justifyContent:'center', fontSize:'1.2rem'
                  }}>
                    📱
                  </div>
                  <div>
                    <strong style={{color:'#0072CE', fontSize:'1rem'}}>Telebirr (Ethio Telecom)</strong>
                    <div style={{fontSize:'0.8rem', color:'var(--text-muted)'}}>Instant Mobile Wallet Payouts</div>
                  </div>
                </div>

                <div className="form-group" style={{marginBottom:0}}>
                  <label style={{fontSize:'0.88rem', fontWeight:600}}>
                    {t(lang, 'telebirr_phone_label')}
                  </label>
                  <input
                    type="text"
                    className="form-control"
                    value={telebirrInput}
                    onChange={(e) => setTelebirrInput(e.target.value)}
                    placeholder="e.g. 0911234567 or 0712345678"
                    maxLength={15}
                    style={{letterSpacing:1, fontFamily:'monospace', fontSize:'1rem'}}
                  />
                  <div style={{fontSize:'0.78rem', color:'var(--text-muted)', marginTop:4}}>
                    Used to disburse your 93% earnings when readers checkout with Telebirr.
                  </div>
                </div>
              </div>

              {/* Split Breakdown Summary Box */}
              <div style={{
                background:'rgba(0,0,0,0.03)',
                borderRadius:8,
                padding:16,
                marginBottom:24,
                border:'1px dashed var(--border)'
              }}>
                <div style={{fontWeight:600, fontSize:'0.88rem', marginBottom:8, color:'var(--text)'}}>
                  📊 Commission Split Breakdown Example
                </div>
                <div style={{display:'flex', justifyContent:'space-between', fontSize:'0.85rem', marginBottom:4}}>
                  <span>Book Purchase Price (Reader pays):</span>
                  <strong>100.00 ETB</strong>
                </div>
                <div style={{display:'flex', justifyContent:'space-between', fontSize:'0.85rem', marginBottom:4, color:'#16a34a'}}>
                  <span>Your Author Payout (93%):</span>
                  <strong>+93.00 ETB</strong>
                </div>
                <div style={{display:'flex', justifyContent:'space-between', fontSize:'0.85rem', color:'#e11d48'}}>
                  <span>GETSE Platform Fee (7%):</span>
                  <strong>-7.00 ETB</strong>
                </div>
              </div>

              <button
                type="submit"
                className="btn btn-primary"
                style={{width:'100%', justifyContent:'center', padding:'14px', fontSize:'1rem'}}
                disabled={savingSettings}
              >
                {savingSettings ? t(lang, 'please_wait') : `💾 ${t(lang, 'save_settings_btn')}`}
              </button>
            </form>
          </div>
        </div>
      )}

      {activeTab === 'settings' && (
        <SettingsPanel />
      )}
    </div>
  )
}

// ─── Admin Page ───────────────────────────────────────────────────────────────
function AdminPage() {
  const { lang } = useLang()
  const [activeTab, setActiveTab] = useState('overview')
  const [stats, setStats] = useState(null)
  const [users, setUsers] = useState([])
  const [books, setBooks] = useState([])
  const [payments, setPayments] = useState([])
  const [loading, setLoading] = useState(true)

  // Filters
  const [userSearch, setUserSearch] = useState('')
  const [userRoleFilter, setUserRoleFilter] = useState('ALL')
  const [bookSearch, setBookSearch] = useState('')
  const [bookLangFilter, setBookLangFilter] = useState('ALL')
  const [txnSearch, setTxnSearch] = useState('')
  const [txnProviderFilter, setTxnProviderFilter] = useState('ALL')
  const [txnStatusFilter, setTxnStatusFilter] = useState('ALL')

  // Broadcast
  const [notifTitle, setNotifTitle] = useState('')
  const [notifMessage, setNotifMessage] = useState('')
  const [notifType, setNotifType] = useState('info')
  const [notifStatus, setNotifStatus] = useState('')

  // Copyright & EIPA Moderation / Pending Books Queue
  const [copyrightQueue, setCopyrightQueue] = useState([])
  const [copyrightFilter, setCopyrightFilter] = useState('PENDING_REVIEW')
  const [copyrightNotes, setCopyrightNotes] = useState({})
  const [copyrightActionLoading, setCopyrightActionLoading] = useState(null)

  // Reader copyright reports
  const [copyrightReports, setCopyrightReports] = useState([])
  const [reportNotes, setReportNotes] = useState({})
  const [reportActionLoading, setReportActionLoading] = useState(null)
  const [copyrightSubTab, setCopyrightSubTab] = useState('eipa')

  // Treasury & org bank accounts
  const [treasury, setTreasury] = useState(null)
  const [treasuryEdit, setTreasuryEdit] = useState(false)
  const [treasuryForm, setTreasuryForm] = useState({})
  const [treasurySaving, setTreasurySaving] = useState(false)

  // Author withdrawals
  const [withdrawals, setWithdrawals] = useState([])
  const [withdrawalNotes, setWithdrawalNotes] = useState({})
  const [withdrawalActionLoading, setWithdrawalActionLoading] = useState(null)
  const [withdrawalFilter, setWithdrawalFilter] = useState('ALL')

  // Sectioned Audit Logs
  const [auditData, setAuditData] = useState({ logs: [], total: 0, totalAll: 0, page: 1, totalPages: 1, sectionCounts: {}, statusCounts: {} })
  const [auditSection, setAuditSection] = useState('ALL')
  const [auditStatus, setAuditStatus] = useState('ALL')
  const [auditRole, setAuditRole] = useState('ALL')
  const [auditSearch, setAuditSearch] = useState('')
  const [auditDateFrom, setAuditDateFrom] = useState('')
  const [auditDateTo, setAuditDateTo] = useState('')
  const [auditPage, setAuditPage] = useState(1)
  const [auditLoading, setAuditLoading] = useState(false)
  const [selectedAuditLog, setSelectedAuditLog] = useState(null)

  // Modal inspection
  const [inspectBook, setInspectBook] = useState(null)

  const loadData = async () => {
    setLoading(true)
    try {
      const [s, u, b, p, cq, tr, cr, wd] = await Promise.all([
        adminApi.getStats(),
        adminApi.getUsers(),
        adminApi.getBooks(),
        adminApi.getPayments().catch(() => []),
        adminApi.getCopyrightQueue('ALL').catch(() => []),
        adminApi.getTreasury().catch(() => null),
        adminApi.getCopyrightReports().catch(() => []),
        adminApi.getWithdrawals().catch(() => []),
      ])
      setStats(s)
      setUsers(u || [])
      setBooks(b || [])
      setPayments(p || [])
      setCopyrightQueue(cq || [])
      setTreasury(tr)
      if (tr?.settings) setTreasuryForm(tr.settings)
      setCopyrightReports(cr || [])
      setWithdrawals(wd || [])
    } catch {}
    setLoading(false)
  }

  const loadAuditLogs = async (overrides = {}) => {
    setAuditLoading(true)
    try {
      const params = {
        section: overrides.section ?? auditSection,
        status: overrides.status ?? auditStatus,
        role: overrides.role ?? auditRole,
        search: overrides.search ?? auditSearch,
        date_from: overrides.dateFrom ?? auditDateFrom,
        date_to: overrides.dateTo ?? auditDateTo,
        page: overrides.page ?? auditPage,
        limit: 40,
      }
      const res = await adminApi.getAuditLogs(params)
      setAuditData(res || { logs: [], total: 0, totalAll: 0, page: 1, totalPages: 1, sectionCounts: {}, statusCounts: {} })
    } catch {}
    setAuditLoading(false)
  }

  const handleExportAuditCsv = async () => {
    try {
      const blob = await adminApi.exportAuditLogs({
        section: auditSection,
        status: auditStatus,
        role: auditRole,
        search: auditSearch,
        date_from: auditDateFrom,
        date_to: auditDateTo,
      })
      const url = window.URL.createObjectURL(new Blob([blob], { type: 'text/csv;charset=utf-8;' }))
      const link = document.createElement('a')
      link.href = url
      link.setAttribute('download', `getse-audit-logs-${auditSection.toLowerCase()}.csv`)
      document.body.appendChild(link)
      link.click()
      link.remove()
      window.URL.revokeObjectURL(url)
    } catch {
      alert('Failed to export audit logs CSV')
    }
  }

  useEffect(() => { loadData(); loadAuditLogs({ page: 1 }) }, [])

  useEffect(() => {
    if (activeTab === 'audit') {
      loadAuditLogs()
    }
  }, [activeTab, auditSection, auditStatus, auditRole, auditPage, auditDateFrom, auditDateTo])

  const handleUpdateCopyright = async (bookId, copyrightStatus, eipaStatus) => {
    setCopyrightActionLoading(bookId)
    try {
      const notes = copyrightNotes[bookId] || ''
      await adminApi.updateCopyrightStatus(bookId, copyrightStatus, eipaStatus, notes)
      setCopyrightQueue(q => q.map(b => b.id === bookId ? { ...b, copyright_status: copyrightStatus, eipa_status: eipaStatus, admin_review_notes: notes } : b))
      setBooks(bs => bs.map(b => b.id === bookId ? { ...b, copyright_status: copyrightStatus, eipa_status: eipaStatus, admin_review_notes: notes } : b))
      alert(`Book #${bookId} status updated to: ${copyrightStatus} (${eipaStatus})`)
    } catch (err) {
      alert(err.response?.data?.message || 'Failed to update copyright status')
    }
    setCopyrightActionLoading(null)
  }

  const deleteUser = async (id, username) => {
    if (!window.confirm(`Remove user "${username}"? This cannot be undone.`)) return
    try {
      await adminApi.deleteUser(id)
      setUsers(u => u.filter(user => user.id !== id))
    } catch (err) {
      alert(err.response?.data?.message || 'Failed to delete user')
    }
  }

  const deleteBook = async (id, title) => {
    if (!window.confirm(`Remove book "${title}"? This cannot be undone.`)) return
    try {
      await adminApi.deleteBook(id)
      setBooks(b => b.filter(bk => bk.id !== id))
      setCopyrightQueue(q => q.filter(bk => bk.id !== id))
      if (inspectBook?.id === id) setInspectBook(null)
    } catch (err) {
      alert(err.response?.data?.message || 'Failed to delete book')
    }
  }

  const handleRoleChange = async (userId, newRole) => {
    try {
      await adminApi.updateUserRole(userId, newRole)
      setUsers(us => us.map(u => u.id === userId ? { ...u, role: newRole } : u))
    } catch (err) {
      alert(err.response?.data?.message || 'Failed to update user role')
    }
  }

  const handleBroadcast = async (e) => {
    e.preventDefault()
    if (!notifTitle || !notifMessage) return
    try {
      await notificationsApi.broadcast(notifTitle, notifMessage, notifType)
      setNotifStatus('✅ Notification sent to all users!')
      setNotifTitle('')
      setNotifMessage('')
      setTimeout(() => setNotifStatus(''), 4000)
    } catch (err) {
      setNotifStatus('❌ Failed to send notification')
    }
  }

  const handleSaveTreasury = async (e) => {
    e.preventDefault()
    setTreasurySaving(true)
    try {
      const updated = await adminApi.updateTreasury(treasuryForm)
      setTreasury(t => ({ ...t, settings: updated }))
      setTreasuryEdit(false)
      alert('✅ Platform bank account settings saved!')
    } catch (err) {
      alert(err.response?.data?.message || 'Failed to save treasury settings')
    }
    setTreasurySaving(false)
  }

  const handleProcessWithdrawal = async (id, action) => {
    setWithdrawalActionLoading(id)
    try {
      const note = withdrawalNotes[id] || ''
      const res = await adminApi.processWithdrawal(id, {
        action,
        admin_note: note,
        payout_ref: action === 'APPROVE_MANUAL' ? note : undefined,
      })
      setWithdrawals(ws => ws.map(w => w.id === id ? { ...w, ...res.withdrawal } : w))
      alert(`✅ ${res.message}`)
    } catch (err) {
      alert(err.response?.data?.message || 'Failed to process withdrawal')
    } finally {
      setWithdrawalActionLoading(null)
    }
  }

  const handleResolveReport = async (reportId, action) => {
    setReportActionLoading(reportId)
    try {
      const notes = reportNotes[reportId] || ''
      await adminApi.resolveCopyrightReport(reportId, action, notes)
      setCopyrightReports(rs => rs.map(r => r.id === reportId
        ? { ...r, status: action === 'TAKE_DOWN' ? 'RESOLVED' : 'DISMISSED' }
        : r))
      alert(`✅ Report ${action === 'TAKE_DOWN' ? 'resolved — book taken down' : 'dismissed'}`)
    } catch (err) {
      alert(err.response?.data?.message || 'Failed to resolve report')
    }
    setReportActionLoading(null)
  }

  // Filtered queries
  const filteredUsers = users.filter(u => {
    const matchesSearch = !userSearch ||
      u.username?.toLowerCase().includes(userSearch.toLowerCase()) ||
      u.email?.toLowerCase().includes(userSearch.toLowerCase())
    const matchesRole = userRoleFilter === 'ALL' || u.role === userRoleFilter
    return matchesSearch && matchesRole
  })

  const filteredBooks = books.filter(b => {
    const matchesSearch = !bookSearch ||
      b.title?.toLowerCase().includes(bookSearch.toLowerCase()) ||
      b.author_name?.toLowerCase().includes(bookSearch.toLowerCase())
    const matchesLang = bookLangFilter === 'ALL' || b.language === bookLangFilter
    return matchesSearch && matchesLang
  })

  const filteredPayments = payments.filter(p => {
    const matchesSearch = !txnSearch ||
      p.transaction_ref?.toLowerCase().includes(txnSearch.toLowerCase()) ||
      p.user_name?.toLowerCase().includes(txnSearch.toLowerCase()) ||
      p.user_email?.toLowerCase().includes(txnSearch.toLowerCase()) ||
      p.book_title?.toLowerCase().includes(txnSearch.toLowerCase())
    const matchesProvider = txnProviderFilter === 'ALL' || p.provider === txnProviderFilter
    const matchesStatus = txnStatusFilter === 'ALL' || p.status === txnStatusFilter
    return matchesSearch && matchesProvider && matchesStatus
  })

  return (
    <div className="page container">
      <div className="section-header" style={{marginBottom: 20}}>
        <div>
          <div className="section-title">{t(lang, 'admin_panel')}</div>
          <div className="section-subtitle">{t(lang, 'platform_kpis')}</div>
        </div>
        <button className="btn btn-outline btn-sm" onClick={loadData}>
          {t(lang, 'refresh')}
        </button>
      </div>

      {/* Navigation Tabs */}
      <div className="admin-tabs">
        <button
          className={`admin-tab ${activeTab === 'overview' ? 'active' : ''}`}
          onClick={() => setActiveTab('overview')}
        >
          📊 {t(lang, 'tab_overview')}
        </button>
        <button
          className={`admin-tab ${activeTab === 'users' ? 'active' : ''}`}
          onClick={() => setActiveTab('users')}
        >
          👥 {t(lang, 'tab_users')}
          <span className="admin-tab-count">{users.length}</span>
        </button>
        <button
          className={`admin-tab ${activeTab === 'books' ? 'active' : ''}`}
          onClick={() => setActiveTab('books')}
        >
          📚 {t(lang, 'tab_books')}
          <span className="admin-tab-count">{books.length}</span>
        </button>
        <button
          className={`admin-tab ${activeTab === 'transactions' ? 'active' : ''}`}
          onClick={() => setActiveTab('transactions')}
        >
          💳 {t(lang, 'tab_transactions')}
          <span className="admin-tab-count">{payments.length}</span>
        </button>
        <button
          className={`admin-tab ${activeTab === 'broadcast' ? 'active' : ''}`}
          onClick={() => setActiveTab('broadcast')}
        >
          📢 {t(lang, 'tab_broadcast')}
        </button>
        <button
          className={`admin-tab ${activeTab === 'copyright' ? 'active' : ''}`}
          onClick={() => setActiveTab('copyright')}
        >
          🛡️ Pending Books
          {copyrightQueue.filter(b => b.copyright_status === 'PENDING' || b.copyright_status === 'FLAGGED').length > 0 && (
            <span className="admin-tab-count" style={{background: copyrightQueue.some(b => b.copyright_status === 'FLAGGED') ? '#ef4444' : '#f59e0b', color:'white'}}>
              {copyrightQueue.filter(b => b.copyright_status === 'PENDING' || b.copyright_status === 'FLAGGED').length}
            </span>
          )}
        </button>
        <button
          className={`admin-tab ${activeTab === 'treasury' ? 'active' : ''}`}
          onClick={() => setActiveTab('treasury')}
        >
          🏦 Treasury
        </button>
        <button
          className={`admin-tab ${activeTab === 'withdrawals' ? 'active' : ''}`}
          onClick={() => setActiveTab('withdrawals')}
        >
          💸 Withdrawals
          {withdrawals.filter(w => w.status === 'PENDING').length > 0 && (
            <span className="admin-tab-count" style={{background:'#f59e0b', color:'white'}}>
              {withdrawals.filter(w => w.status === 'PENDING').length}
            </span>
          )}
        </button>
        <button
          className={`admin-tab ${activeTab === 'audit' ? 'active' : ''}`}
          onClick={() => setActiveTab('audit')}
        >
          📜 Audit Logs
          <span className="admin-tab-count">{auditData.totalAll || 0}</span>
        </button>
        <button
          className={`admin-tab ${activeTab === 'settings' ? 'active' : ''}`}
          onClick={() => setActiveTab('settings')}
        >
          ⚙️ Settings
        </button>
      </div>

      {/* ─── TAB 1: OVERVIEW ─── */}
      {activeTab === 'overview' && (
        <div>
          {/* Main Stats Grid */}
          <div className="stats-grid" style={{marginBottom: 32}}>
            <div className="card stat-card">
              <div className="stat-value" style={{color: 'var(--primary)'}}>
                {loading ? '...' : (stats?.totalUsers ?? users.length ?? '—')}
              </div>
              <div className="stat-label">{t(lang, 'total_users')}</div>
              <div style={{fontSize:'0.8rem', color:'var(--text-muted)', marginTop:4}}>
                {users.filter(u => u.role === 'READER').length} Readers · {users.filter(u => u.role === 'AUTHOR').length} Authors
              </div>
            </div>

            <div className="card stat-card">
              <div className="stat-value" style={{color: '#1a8a1a'}}>
                {loading ? '...' : (stats?.totalBooks ?? books.length ?? '—')}
              </div>
              <div className="stat-label">{t(lang, 'total_books')}</div>
              <div style={{fontSize:'0.8rem', color:'var(--text-muted)', marginTop:4}}>
                {books.filter(b => b.patent_url).length} with Patent / IP Document
              </div>
            </div>

            <div className="card stat-card">
              <div className="stat-value" style={{color: '#eab308'}}>
                {loading ? '...' : (stats?.totalPurchases ?? '—')}
              </div>
              <div className="stat-label">{t(lang, 'total_purchases')}</div>
              <div style={{fontSize:'0.8rem', color:'var(--text-muted)', marginTop:4}}>
                {payments.length} Recorded Transactions
              </div>
            </div>

            <div className="card stat-card">
              <div className="stat-value" style={{color: '#dc2626'}}>
                {loading ? '...' : `${parseFloat(stats?.totalRevenue || stats?.total_revenue || 0).toFixed(0)} ETB`}
              </div>
              <div className="stat-label">{t(lang, 'total_revenue')}</div>
              <div style={{fontSize:'0.8rem', color:'var(--text-muted)', marginTop:4}}>
                Telebirr & CBE Birr Platform Total
              </div>
            </div>
          </div>

          {/* Quick Shortcuts & Overview Cards */}
          <div style={{display:'grid', gridTemplateColumns:'repeat(auto-fit, minmax(min(100%, 280px), 1fr))', gap:20, marginBottom:32}}>
            <div className="card">
              <div className="section-title" style={{fontSize:'1.05rem', marginBottom:12}}>⚡ Quick Admin Actions</div>
              <div style={{display:'flex', flexDirection:'column', gap:10}}>
                <button className="btn btn-outline" style={{justifyContent:'flex-start'}} onClick={() => setActiveTab('users')}>
                  👥 Manage {users.length} Registered Users →
                </button>
                <button className="btn btn-outline" style={{justifyContent:'flex-start'}} onClick={() => setActiveTab('books')}>
                  📚 Review Books & Patent Docs ({books.length}) →
                </button>
                <button className="btn btn-outline" style={{justifyContent:'flex-start'}} onClick={() => setActiveTab('transactions')}>
                  💳 Inspect {payments.length} Payment Transactions →
                </button>
                <button className="btn btn-outline" style={{justifyContent:'flex-start'}} onClick={() => setActiveTab('audit')}>
                  📜 View Sectioned Audit Logs ({auditData.totalAll || 0} events) →
                </button>
                <button className="btn btn-outline" style={{justifyContent:'flex-start', color:'#0369a1', borderColor:'#0ea5e9'}} onClick={() => setActiveTab('copyright')}>
                  🛡️ Review Pending &amp; Flagged Books ({copyrightQueue.filter(b => b.copyright_status === 'PENDING' || b.copyright_status === 'FLAGGED').length} pending) →
                </button>
                <button className="btn btn-primary" style={{justifyContent:'flex-start'}} onClick={() => setActiveTab('broadcast')}>
                  📢 Send Broadcast Announcement →
                </button>
              </div>
            </div>

            <div className="card">
              <div className="section-title" style={{fontSize:'1.05rem', marginBottom:12}}>🇪🇹 Payment Providers Breakdown</div>
              <div style={{display:'flex', flexDirection:'column', gap:14}}>
                <div style={{display:'flex', justifyContent:'space-between', alignItems:'center', padding:'8px 12px', background:'#f8fafc', borderRadius:8}}>
                  <div style={{display:'flex', alignItems:'center', gap:8}}>
                    <span className="badge badge-provider-telebirr">TELEBIRR</span>
                    <span style={{fontWeight:600}}>Telebirr Mobile Payments</span>
                  </div>
                  <strong>{payments.filter(p => p.provider === 'TELEBIRR').length} txns</strong>
                </div>
                <div style={{display:'flex', justifyContent:'space-between', alignItems:'center', padding:'8px 12px', background:'#f8fafc', borderRadius:8}}>
                  <div style={{display:'flex', alignItems:'center', gap:8}}>
                    <span className="badge badge-provider-cbe">CBE BIRR</span>
                    <span style={{fontWeight:600}}>Commercial Bank of Ethiopia</span>
                  </div>
                  <strong>{payments.filter(p => p.provider === 'CBE').length} txns</strong>
                </div>
                <div style={{fontSize:'0.85rem', color:'var(--text-muted)', lineHeight:1.5}}>
                  Simulated local mobile banking integrations for Ethiopian digital commerce.
                </div>
              </div>
            </div>
          </div>

          {/* Recent Transactions Snippet */}
          <div className="card">
            <div className="admin-card-header">
              <div className="section-title" style={{fontSize:'1.05rem'}}>⏱️ {t(lang, 'recent_activity')}</div>
              {payments.length > 0 && (
                <button className="btn btn-outline btn-sm" onClick={() => setActiveTab('transactions')}>
                  View all ({payments.length})
                </button>
              )}
            </div>
            {payments.length === 0 ? (
              <div style={{textAlign:'center', color:'var(--text-muted)', padding:24}}>
                {t(lang, 'no_transactions')}
              </div>
            ) : (
              <div className="table-responsive">
                <table className="table">
                  <thead>
                    <tr>
                      <th>{t(lang, 'txn_ref')}</th>
                      <th>{t(lang, 'buyer')}</th>
                      <th>{t(lang, 'book')}</th>
                      <th>{t(lang, 'provider')}</th>
                      <th>{t(lang, 'amount')}</th>
                      <th>{t(lang, 'status')}</th>
                      <th>{t(lang, 'date')}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {payments.slice(0, 5).map(p => (
                      <tr key={p.id}>
                        <td><code>{p.transaction_ref}</code></td>
                        <td><strong>{p.user_name || p.user_email || `User #${p.user_id}`}</strong></td>
                        <td>{p.book_title || `Book #${p.book_id}`}</td>
                        <td>
                          <span className={`badge ${p.provider === 'TELEBIRR' ? 'badge-provider-telebirr' : 'badge-provider-cbe'}`}>
                            {p.provider}
                          </span>
                        </td>
                        <td><strong>{p.amount} ETB</strong></td>
                        <td>
                          <span className={`badge ${p.status === 'COMPLETED' ? 'badge-status-completed' : 'badge-status-pending'}`}>
                            {p.status}
                          </span>
                        </td>
                        <td style={{fontSize:'0.85rem', color:'var(--text-muted)'}}>{new Date(p.created_at).toLocaleString()}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
      )}

      {/* ─── TAB 2: USER MANAGEMENT ─── */}
      {activeTab === 'users' && (
        <div className="card">
          <div className="admin-toolbar">
            <div className="admin-search-box">
              <input
                type="text"
                className="admin-search-input"
                placeholder={t(lang, 'search_users_ph')}
                value={userSearch}
                onChange={e => setUserSearch(e.target.value)}
              />
            </div>
            <div className="admin-filters">
              <select
                className="admin-select"
                value={userRoleFilter}
                onChange={e => setUserRoleFilter(e.target.value)}
              >
                <option value="ALL">{t(lang, 'all_roles')} ({users.length})</option>
                <option value="READER">READER ({users.filter(u => u.role === 'READER').length})</option>
                <option value="AUTHOR">AUTHOR ({users.filter(u => u.role === 'AUTHOR').length})</option>
                <option value="ADMIN">ADMIN ({users.filter(u => u.role === 'ADMIN').length})</option>
              </select>
            </div>
          </div>

          {loading ? (
            <div className="loading"><div className="spinner" /></div>
          ) : (
            <div className="table-responsive">
              <table className="table">
                <thead>
                  <tr>
                    <th>#</th>
                    <th>{t(lang, 'username')}</th>
                    <th>{t(lang, 'email')}</th>
                    <th>{t(lang, 'user_role')}</th>
                    <th>{t(lang, 'joined_date')}</th>
                    <th>{t(lang, 'actions')}</th>
                  </tr>
                </thead>
                <tbody>
                  {filteredUsers.length === 0 ? (
                    <tr>
                      <td colSpan={6} style={{textAlign:'center', color:'var(--text-muted)', padding:32}}>
                        {t(lang, 'no_users_found')}
                      </td>
                    </tr>
                  ) : filteredUsers.map(u => (
                    <tr key={u.id}>
                      <td style={{color:'var(--text-muted)'}}>{u.id}</td>
                      <td>
                        <strong>{u.username}</strong>
                      </td>
                      <td>{u.email}</td>
                      <td>
                        <select
                          value={u.role}
                          onChange={(e) => handleRoleChange(u.id, e.target.value)}
                          className={`badge ${u.role === 'ADMIN' ? 'badge-role-admin' : u.role === 'AUTHOR' ? 'badge-role-author' : 'badge-role-reader'}`}
                          style={{fontWeight:700, cursor:'pointer', padding:'4px 8px'}}
                        >
                          <option value="READER">READER</option>
                          <option value="AUTHOR">AUTHOR</option>
                          <option value="ADMIN">ADMIN</option>
                        </select>
                      </td>
                      <td style={{color:'var(--text-muted)', fontSize:'0.85rem'}}>
                        {new Date(u.created_at).toLocaleDateString()}
                      </td>
                      <td>
                        {u.role !== 'ADMIN' && (
                          <button
                            className="btn btn-danger btn-sm"
                            onClick={() => deleteUser(u.id, u.username)}
                          >
                            {t(lang, 'remove')}
                          </button>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {/* ─── TAB 3: BOOKS & PATENTS ─── */}
      {activeTab === 'books' && (
        <div className="card">
          <div className="admin-toolbar">
            <div className="admin-search-box">
              <input
                type="text"
                className="admin-search-input"
                placeholder={t(lang, 'search_books_ph')}
                value={bookSearch}
                onChange={e => setBookSearch(e.target.value)}
              />
            </div>
            <div className="admin-filters">
              <select
                className="admin-select"
                value={bookLangFilter}
                onChange={e => setBookLangFilter(e.target.value)}
              >
                <option value="ALL">{t(lang, 'all_languages')} ({books.length})</option>
                <option value="Amharic">አማርኛ (Amharic)</option>
                <option value="English">English</option>
                <option value="Oromia">Afaan Oromoo</option>
                <option value="Tigrinya">ትግርኛ (Tigrinya)</option>
              </select>
            </div>
          </div>

          {loading ? (
            <div className="loading"><div className="spinner" /></div>
          ) : (
            <div className="table-responsive">
              <table className="table">
                <thead>
                  <tr>
                    <th>#</th>
                    <th>{t(lang, 'book')}</th>
                    <th>{t(lang, 'title_author')}</th>
                    <th>Language</th>
                    <th>Price</th>
                    <th>{t(lang, 'patent_doc')}</th>
                    <th>Published</th>
                    <th>{t(lang, 'actions')}</th>
                  </tr>
                </thead>
                <tbody>
                  {filteredBooks.length === 0 ? (
                    <tr>
                      <td colSpan={8} style={{textAlign:'center', color:'var(--text-muted)', padding:32}}>
                        No books match the filter criteria
                      </td>
                    </tr>
                  ) : filteredBooks.map(b => (
                    <tr key={b.id}>
                      <td style={{color:'var(--text-muted)'}}>{b.id}</td>
                      <td>
                        <div style={{display:'flex', alignItems:'center', gap:10}}>
                          {b.cover_image_url ? (
                            <img
                              src={b.cover_image_url}
                              alt={b.title}
                              style={{width:36, height:48, objectFit:'cover', borderRadius:4}}
                              onError={e => { e.target.style.display = 'none' }}
                            />
                          ) : (
                            <div style={{width:36, height:48, background:'#e2e8f0', borderRadius:4, display:'flex', alignItems:'center', justifyContent:'center'}}>📖</div>
                          )}
                          <div>
                            <strong>{b.title}</strong>
                            {b.total_purchases > 0 && (
                              <div style={{fontSize:'0.75rem', color:'var(--text-muted)'}}>
                                {b.total_purchases} {t(lang, 'sold')}
                              </div>
                            )}
                          </div>
                        </div>
                      </td>
                      <td>
                        <div>{b.author_name}</div>
                        <div style={{fontSize:'0.75rem', color:'var(--text-muted)'}}>{b.author_email}</div>
                      </td>
                      <td><span className="badge badge-green">{b.language}</span></td>
                      <td><strong>{b.price} ETB</strong></td>
                      <td>
                        {b.patent_url ? (
                          <a
                            href={b.patent_url}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="patent-badge-yes"
                            title="Inspect author patent / copyright certificate"
                          >
                            📜 {t(lang, 'view_patent')} ↗
                          </a>
                        ) : (
                          <span className="patent-badge-no">
                            ⚠️ {t(lang, 'no_patent')}
                          </span>
                        )}
                      </td>
                      <td style={{color:'var(--text-muted)', fontSize:'0.85rem'}}>
                        {new Date(b.published_at).toLocaleDateString()}
                      </td>
                      <td>
                        <div style={{display:'flex', gap:6}}>
                          <button
                            className="btn btn-outline btn-sm"
                            onClick={() => setInspectBook(b)}
                          >
                            Inspect
                          </button>
                          <button
                            className="btn btn-danger btn-sm"
                            onClick={() => deleteBook(b.id, b.title)}
                          >
                            {t(lang, 'delete')}
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {/* ─── TAB 4: TRANSACTIONS & PAYMENTS ─── */}
      {activeTab === 'transactions' && (
        <div>
          {/* Summary strip */}
          <div style={{display:'grid', gridTemplateColumns:'repeat(auto-fit, minmax(200px,1fr))', gap:12, marginBottom:20}}>
            {[
              { label:'Gross Volume', val:`${payments.filter(p=>p.status==='COMPLETED').reduce((s,p)=>s+parseFloat(p.amount||0),0).toFixed(2)} ETB`, color:'#2563eb' },
              { label:'Platform 7% Commission', val:`${payments.filter(p=>p.status==='COMPLETED').reduce((s,p)=>s+parseFloat(p.admin_amount||0),0).toFixed(2)} ETB`, color:'#dc2626' },
              { label:'Author 93% Royalties', val:`${payments.filter(p=>p.status==='COMPLETED').reduce((s,p)=>s+parseFloat(p.author_amount||0),0).toFixed(2)} ETB`, color:'#16a34a' },
              { label:'Total Transactions', val:payments.length, color:'#7c3aed' },
            ].map(k => (
              <div key={k.label} className="card stat-card" style={{margin:0}}>
                <div className="stat-value" style={{color:k.color, fontSize:'1.4rem'}}>{k.val}</div>
                <div className="stat-label">{k.label}</div>
              </div>
            ))}
          </div>

          <div className="card">
            <div className="admin-toolbar">
              <div className="admin-search-box">
                <input
                  type="text"
                  className="admin-search-input"
                  placeholder={t(lang, 'search_txns_ph')}
                  value={txnSearch}
                  onChange={e => setTxnSearch(e.target.value)}
                />
              </div>
              <div className="admin-filters">
                <select className="admin-select" value={txnProviderFilter} onChange={e => setTxnProviderFilter(e.target.value)}>
                  <option value="ALL">{t(lang, 'all_providers')} ({payments.length})</option>
                  <option value="TELEBIRR">Telebirr ({payments.filter(p => p.provider === 'TELEBIRR').length})</option>
                  <option value="CBE">CBE Birr ({payments.filter(p => p.provider === 'CBE').length})</option>
                </select>
                <select className="admin-select" value={txnStatusFilter} onChange={e => setTxnStatusFilter(e.target.value)}>
                  <option value="ALL">{t(lang, 'all_statuses')}</option>
                  <option value="COMPLETED">COMPLETED</option>
                  <option value="PENDING">PENDING</option>
                </select>
              </div>
            </div>

            {loading ? (
              <div className="loading"><div className="spinner" /></div>
            ) : (
              <div className="table-responsive">
                <table className="table">
                  <thead>
                    <tr>
                      <th>#</th>
                      <th>{t(lang, 'txn_ref')}</th>
                      <th>{t(lang, 'buyer')}</th>
                      <th>Book / Author</th>
                      <th>{t(lang, 'provider')}</th>
                      <th>Total</th>
                      <th style={{color:'#16a34a'}}>93% Royalty</th>
                      <th style={{color:'#dc2626'}}>7% Platform</th>
                      <th>Author Account</th>
                      <th>{t(lang, 'status')}</th>
                      <th>{t(lang, 'date')}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {filteredPayments.length === 0 ? (
                      <tr>
                        <td colSpan={11} style={{textAlign:'center', color:'var(--text-muted)', padding:32}}>
                          {t(lang, 'no_transactions')}
                        </td>
                      </tr>
                    ) : filteredPayments.map(p => (
                      <tr key={p.id}>
                        <td style={{color:'var(--text-muted)'}}>{p.id}</td>
                        <td><code style={{fontSize:'0.78rem'}}>{p.transaction_ref}</code></td>
                        <td>
                          <strong>{p.user_name || `User #${p.user_id}`}</strong>
                          {p.user_email && <div style={{fontSize:'0.72rem', color:'var(--text-muted)'}}>{p.user_email}</div>}
                        </td>
                        <td>
                          <strong>{p.book_title || `Book #${p.book_id}`}</strong>
                          {p.author_name && <div style={{fontSize:'0.72rem', color:'var(--text-muted)'}}>by {p.author_name}</div>}
                        </td>
                        <td>
                          <span className={`badge ${p.provider === 'TELEBIRR' ? 'badge-provider-telebirr' : 'badge-provider-cbe'}`}>
                            {p.provider}
                          </span>
                        </td>
                        <td><strong>{parseFloat(p.amount||0).toFixed(2)} ETB</strong></td>
                        <td style={{color:'#16a34a', fontWeight:700}}>{parseFloat(p.author_amount||0).toFixed(2)} ETB</td>
                        <td style={{color:'#dc2626', fontWeight:700}}>{parseFloat(p.admin_amount||0).toFixed(2)} ETB</td>
                        <td style={{fontSize:'0.75rem'}}>
                          {p.provider === 'TELEBIRR'
                            ? (p.author_telebirr_phone ? <span>📱 {p.author_telebirr_phone}</span> : <span style={{color:'#9ca3af'}}>Not set</span>)
                            : (p.author_cbe_account ? <span>🏦 {p.author_cbe_account}</span> : <span style={{color:'#9ca3af'}}>Not set</span>)
                          }
                        </td>
                        <td>
                          <span className={`badge ${p.status === 'COMPLETED' ? 'badge-status-completed' : 'badge-status-pending'}`}>
                            {p.status}
                          </span>
                        </td>
                        <td style={{color:'var(--text-muted)', fontSize:'0.82rem'}}>
                          {new Date(p.created_at).toLocaleString()}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
      )}


      {/* ─── TAB 5: BROADCAST NOTIFICATION ─── */}
      {activeTab === 'broadcast' && (
        <div className="card" style={{maxWidth: 720, margin:'0 auto'}}>
          <div className="section-title" style={{fontSize:'1.15rem', marginBottom:12}}>
            {t(lang, 'send_broadcast_title')}
          </div>
          <p style={{color:'var(--text-muted)', fontSize:'0.9rem', marginBottom:20}}>
            Send instant notifications and platform announcements to all registered reader and author accounts.
          </p>

          {notifStatus && (
            <div style={{
              padding:'12px 16px',
              borderRadius:8,
              marginBottom:16,
              background: notifStatus.includes('✅') ? '#f0fdf4' : '#fef2f2',
              color: notifStatus.includes('✅') ? '#166534' : '#991b1b',
              fontWeight:600
            }}>
              {notifStatus}
            </div>
          )}

          <form onSubmit={handleBroadcast} style={{display:'grid', gap:16}}>
            <div>
              <label style={{display:'block', marginBottom:6, fontWeight:600, fontSize:'0.88rem'}}>
                {t(lang, 'notif_title_ph')}
              </label>
              <input
                type="text"
                className="form-input"
                placeholder={t(lang, 'notif_title_ph')}
                value={notifTitle}
                onChange={e => setNotifTitle(e.target.value)}
                required
              />
            </div>

            <div className="grid-2">
              <div>
                <label style={{display:'block', marginBottom:6, fontWeight:600, fontSize:'0.88rem'}}>
                  {t(lang, 'notif_type')}
                </label>
                <select
                  className="form-input"
                  value={notifType}
                  onChange={e => setNotifType(e.target.value)}
                >
                  <option value="info">ℹ️ General Info</option>
                  <option value="announcement">📢 Platform Announcement</option>
                  <option value="warning">⚠️ Important Alert</option>
                </select>
              </div>
              <div style={{display:'flex', alignItems:'flex-end'}}>
                <div style={{fontSize:'0.82rem', color:'var(--text-muted)', paddingBottom:10}}>
                  Recipients: <strong>{users.length} registered users</strong>
                </div>
              </div>
            </div>

            <div>
              <label style={{display:'block', marginBottom:6, fontWeight:600, fontSize:'0.88rem'}}>
                {t(lang, 'notif_msg_ph')}
              </label>
              <textarea
                className="form-input"
                placeholder={t(lang, 'notif_msg_ph')}
                value={notifMessage}
                onChange={e => setNotifMessage(e.target.value)}
                rows={4}
                required
              />
            </div>

            <button type="submit" className="btn btn-primary" style={{justifySelf:'start', padding:'12px 24px'}}>
              {t(lang, 'send_broadcast_btn')}
            </button>
          </form>
        </div>
      )}

      {/* ─── TAB 6: PENDING BOOKS & AUTOMATED CONTENT MODERATION ─── */}
      {activeTab === 'copyright' && (
        <div className="card">
          <div className="admin-card-header" style={{marginBottom:16}}>
            <div>
              <div className="section-title" style={{fontSize:'1.15rem'}}>🛡️ Pending Books &amp; Automated Content Moderation</div>
              <div style={{color:'var(--text-muted)', fontSize:'0.85rem', marginTop:2}}>
                Every uploaded book is scanned for copyright infringement, unauthorized authorship, recycled content, online mirrors, and published-book similarity. Approve clean books to upload them live, or block flagged books.
              </div>
            </div>
            {/* Sub-tab switcher */}
            <div style={{display:'flex', gap:8}}>
              <button
                className={`btn btn-sm ${copyrightSubTab === 'eipa' ? 'btn-primary' : 'btn-outline'}`}
                onClick={() => setCopyrightSubTab('eipa')}
              >
                📋 Pending Books
                {copyrightQueue.filter(b => b.copyright_status === 'PENDING' || b.copyright_status === 'FLAGGED').length > 0 && (
                  <span style={{marginLeft:6, background:'#ef4444', color:'white', borderRadius:999, padding:'1px 6px', fontSize:'0.72rem'}}>
                    {copyrightQueue.filter(b => b.copyright_status === 'PENDING' || b.copyright_status === 'FLAGGED').length}
                  </span>
                )}
              </button>
              <button
                className={`btn btn-sm ${copyrightSubTab === 'reports' ? 'btn-primary' : 'btn-outline'}`}
                onClick={() => setCopyrightSubTab('reports')}
              >
                🚩 Reader Reports
                {copyrightReports.filter(r => !r.status || r.status === 'PENDING').length > 0 && (
                  <span style={{marginLeft:6, background:'#ef4444', color:'white', borderRadius:999, padding:'1px 6px', fontSize:'0.72rem'}}>
                    {copyrightReports.filter(r => !r.status || r.status === 'PENDING').length}
                  </span>
                )}
              </button>
            </div>
          </div>

          {copyrightSubTab === 'eipa' && (() => {
            const matchesFilter = (b) => {
              if (copyrightFilter === 'ALL') return true
              if (copyrightFilter === 'PENDING_REVIEW') return b.copyright_status === 'PENDING' || b.copyright_status === 'FLAGGED'
              if (copyrightFilter === 'BLOCKED') return b.copyright_status === 'BLOCKED' || b.copyright_status === 'REJECTED'
              return b.copyright_status === copyrightFilter
            }
            const visibleQueue = copyrightQueue.filter(matchesFilter)
            return (
            <div>
            <div className="admin-filters" style={{marginBottom:12}}>
              <select
                className="admin-select"
                value={copyrightFilter}
                onChange={e => setCopyrightFilter(e.target.value)}
              >
                <option value="PENDING_REVIEW">⏳ Pending &amp; Flagged ({copyrightQueue.filter(b => b.copyright_status === 'PENDING' || b.copyright_status === 'FLAGGED').length})</option>
                <option value="FLAGGED">🚩 Flagged Only ({copyrightQueue.filter(b => b.copyright_status === 'FLAGGED').length})</option>
                <option value="PENDING">⏳ Clean Pending ({copyrightQueue.filter(b => b.copyright_status === 'PENDING').length})</option>
                <option value="BLOCKED">🚫 Blocked ({copyrightQueue.filter(b => b.copyright_status === 'BLOCKED' || b.copyright_status === 'REJECTED').length})</option>
                <option value="APPROVED">✅ Approved &amp; Live ({copyrightQueue.filter(b => b.copyright_status === 'APPROVED').length})</option>
                <option value="ALL">All Submissions ({copyrightQueue.length})</option>
              </select>
            </div>

          {loading ? (
            <div className="loading"><div className="spinner" /></div>
          ) : visibleQueue.length === 0 ? (
            <div style={{textAlign:'center', color:'var(--text-muted)', padding:36}}>
              🛡️ No books in this review filter right now.
            </div>
          ) : (
            <div className="table-responsive">
              <table className="table">
                <thead>
                  <tr>
                    <th>#</th>
                    <th>{t(lang, 'book')}</th>
                    <th>{t(lang, 'title_author')}</th>
                    <th>Automated Content Checks</th>
                    <th>Status</th>
                    <th>EIPA / Proof</th>
                    <th>Admin Decision</th>
                  </tr>
                </thead>
                <tbody>
                  {visibleQueue.map(b => {
                      const details = b.copyright_details || {}
                      const checks = details.checks || null
                      const score = parseFloat(b.copyright_score || 0)
                      const scoreColor = score >= 60 ? '#dc2626' : score >= 30 ? '#d97706' : '#16a34a'
                      const isBlocked = b.copyright_status === 'BLOCKED' || b.copyright_status === 'REJECTED'
                      const isApproved = b.copyright_status === 'APPROVED'
                      return (
                        <tr key={b.id} style={{verticalAlign:'top'}}>
                          <td style={{color:'var(--text-muted)'}}>{b.id}</td>
                          <td>
                            <div style={{display:'flex', gap:10, alignItems:'flex-start'}}>
                              {b.cover_image_url ? (
                                <img src={b.cover_image_url} alt={b.title} style={{width:36, height:48, objectFit:'cover', borderRadius:4}} />
                              ) : (
                                <div style={{width:36, height:48, background:'#e2e8f0', borderRadius:4, display:'flex', alignItems:'center', justifyContent:'center'}}>📖</div>
                              )}
                              <div>
                                <strong>{b.title}</strong>
                                <div style={{fontSize:'0.75rem', color:'var(--text-muted)'}}>{b.language} · {b.is_free ? 'Free' : `${b.price} ETB`}</div>
                                {details.matched_book && (
                                  <div style={{fontSize:'0.72rem', color:'#dc2626', marginTop:4}}>
                                    ⚠️ Match: "{details.matched_book.title}" (@{details.matched_book.author})
                                  </div>
                                )}
                              </div>
                            </div>
                          </td>
                          <td>
                            <div>
                              {b.author_name}
                              {b.author_fayda_verified ? (
                                <span style={{marginLeft:6, fontSize:'0.68rem', fontWeight:700, padding:'1px 6px', borderRadius:999, background:'#ccfbf1', color:'#0f766e'}}>
                                  🪪 Fayda Verified
                                </span>
                              ) : (
                                <span style={{marginLeft:6, fontSize:'0.68rem', fontWeight:700, padding:'1px 6px', borderRadius:999, background:'#f1f5f9', color:'#64748b'}}>
                                  Unverified ID
                                </span>
                              )}
                            </div>
                            <div style={{fontSize:'0.75rem', color:'var(--text-muted)'}}>{b.author_email}</div>
                            {b.author_fayda_verified && b.fayda_verified_name && (
                              <div style={{fontSize:'0.72rem', color:'#0f766e', marginTop:2}}>
                                Legal: {b.fayda_verified_name} ({b.fayda_fan_masked})
                              </div>
                            )}
                          </td>
                          <td style={{minWidth:220}}>
                            <div style={{display:'flex', alignItems:'center', gap:6, marginBottom:4, flexWrap:'wrap'}}>
                              <div style={{width:10, height:10, borderRadius:'50%', background:scoreColor}} />
                              <strong style={{color:scoreColor}}>Risk {score.toFixed(0)}%</strong>
                              {details.manuscript_similarity_pct > 0 && (
                                <span style={{fontSize:'0.7rem', color:'#b91c1c', fontWeight:700}}>
                                  · {details.manuscript_similarity_pct}% manuscript overlap
                                </span>
                              )}
                              {details.title_content_match_pct !== undefined && (
                                <span style={{fontSize:'0.7rem', color: details.title_content_match_pct < 34 ? '#b91c1c' : '#15803d', fontWeight:700}}>
                                  · Title {details.title_content_match_pct}% / Desc {details.description_content_match_pct ?? 0}% match
                                </span>
                              )}
                            </div>
                            {checks && (
                              <div style={{display:'flex', flexWrap:'wrap', gap:4, marginBottom:4}}>
                                {Object.entries(checks).map(([ckKey, ck]) => (
                                  <span key={ckKey} style={{
                                    fontSize:'0.66rem', fontWeight:700, padding:'1px 6px', borderRadius:6,
                                    background: ck.status === 'FLAGGED' ? '#fee2e2' : '#dcfce7',
                                    color: ck.status === 'FLAGGED' ? '#991b1b' : '#166534',
                                  }}>
                                    {ck.status === 'FLAGGED' ? '🚩' : '✓'} {ck.label.split(' ')[0]}
                                  </span>
                                ))}
                              </div>
                            )}
                            {details.flag_reasons?.slice(0, 2).map((fr, fi) => (
                              <div key={fi} style={{fontSize:'0.7rem', color:'#4b5563', marginTop:2, maxWidth:240}}>
                                {fr}
                              </div>
                            ))}
                          </td>
                          <td>
                            <span style={{
                              padding:'3px 8px', borderRadius:999, fontSize:'0.74rem', fontWeight:700,
                              background: isApproved ? '#dcfce7' : b.copyright_status === 'FLAGGED' ? '#fef9c3' : b.copyright_status === 'PENDING' ? '#dbeafe' : '#fee2e2',
                              color: isApproved ? '#166534' : b.copyright_status === 'FLAGGED' ? '#854d0e' : b.copyright_status === 'PENDING' ? '#1e40af' : '#991b1b',
                            }}>
                              {isBlocked ? 'BLOCKED' : b.copyright_status}
                            </span>
                          </td>
                          <td>
                            <div style={{fontSize:'0.78rem', fontWeight:600}}>{b.eipa_reg_number || (b.is_government_book ? 'Gov Exempt' : '—')}</div>
                            {b.eipa_doc_url ? (
                              <a
                                href={b.eipa_doc_url}
                                target="_blank"
                                rel="noopener noreferrer"
                                style={{fontSize:'0.74rem', color:'#0284c7', fontWeight:600, display:'inline-block', marginTop:2}}
                              >
                                {t(lang, 'view_eipa_cert')}
                              </a>
                            ) : (
                              <span style={{fontSize:'0.72rem', color:'#9ca3af'}}>{t(lang, 'no_eipa_cert')}</span>
                            )}
                            {b.file_url && (
                              <div>
                                <a
                                  href={b.file_url}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  style={{fontSize:'0.72rem', color:'#15803d', fontWeight:600, display:'inline-block', marginTop:2}}
                                >
                                  Inspect Manuscript ↗
                                </a>
                              </div>
                            )}
                          </td>
                          <td>
                            <div style={{display:'flex', flexDirection:'column', gap:6, minWidth:170}}>
                              <input
                                type="text"
                                className="form-input"
                                style={{padding:'4px 8px', fontSize:'0.75rem'}}
                                placeholder="Admin review note / block reason..."
                                value={copyrightNotes[b.id] ?? b.admin_review_notes ?? ''}
                                onChange={e => setCopyrightNotes({ ...copyrightNotes, [b.id]: e.target.value })}
                              />
                              <div style={{display:'flex', gap:4}}>
                                <button
                                  className="btn btn-success btn-sm"
                                  style={{flex:1, fontSize:'0.72rem', padding:'5px 6px', justifyContent:'center'}}
                                  disabled={copyrightActionLoading === b.id}
                                  onClick={() => handleUpdateCopyright(b.id, 'APPROVED', b.is_government_book ? 'GOV_EXEMPT' : 'EIPA_VERIFIED')}
                                >
                                  ✅ Approve &amp; Upload
                                </button>
                                <button
                                  className="btn btn-danger btn-sm"
                                  style={{flex:1, fontSize:'0.72rem', padding:'5px 6px', justifyContent:'center'}}
                                  disabled={copyrightActionLoading === b.id}
                                  onClick={() => handleUpdateCopyright(b.id, 'BLOCKED', 'EIPA_REJECTED')}
                                >
                                  🚫 Block
                                </button>
                              </div>
                            </div>
                          </td>
                        </tr>
                      )
                    })}
                </tbody>
              </table>
            </div>
          )}
          </div>
            )
          })()}
        {/* Reader copyright reports sub-tab */}
        {copyrightSubTab === 'reports' && (


          <div>
            {copyrightReports.length === 0 ? (
              <div style={{textAlign:'center', color:'var(--text-muted)', padding:36}}>
                📭 No reader copyright reports submitted yet.
              </div>
            ) : (
              <div className="table-responsive">
                <table className="table">
                  <thead>
                    <tr>
                      <th>#</th>
                      <th>Book</th>
                      <th>Author</th>
                      <th>Reported By</th>
                      <th>Reason</th>
                      <th>Status</th>
                      <th>Date</th>
                      <th>Admin Action</th>
                    </tr>
                  </thead>
                  <tbody>
                    {copyrightReports.map(r => (
                      <tr key={r.id} style={{verticalAlign:'top'}}>
                        <td style={{color:'var(--text-muted)'}}>{r.id}</td>
                        <td>
                          <strong>{r.book_title}</strong>
                          <div style={{fontSize:'0.72rem', color: (r.book_copyright_status === 'REJECTED' || r.book_copyright_status === 'BLOCKED') ? '#dc2626' : 'var(--text-muted)'}}>
                            {r.book_copyright_status}
                          </div>
                        </td>
                        <td>
                          <div>{r.author_name}</div>
                          <div style={{fontSize:'0.72rem', color:'var(--text-muted)'}}>{r.author_email}</div>
                        </td>
                        <td>
                          <div>{r.reporter_name}</div>
                          <div style={{fontSize:'0.72rem', color:'var(--text-muted)'}}>{r.reporter_email}</div>
                        </td>
                        <td>
                          <strong>{r.reason}</strong>
                          {r.description && <div style={{fontSize:'0.75rem', color:'var(--text-muted)', maxWidth:160, marginTop:2}}>{r.description.slice(0,80)}{r.description.length>80?'…':''}</div>}
                        </td>
                        <td>
                          <span style={{
                            padding:'3px 8px', borderRadius:999, fontSize:'0.75rem', fontWeight:700,
                            background: r.status === 'RESOLVED' ? '#dcfce7' : r.status === 'DISMISSED' ? '#f1f5f9' : '#fef9c3',
                            color: r.status === 'RESOLVED' ? '#166534' : r.status === 'DISMISSED' ? '#475569' : '#854d0e',
                          }}>
                            {r.status || 'PENDING'}
                          </span>
                        </td>
                        <td style={{fontSize:'0.8rem', color:'var(--text-muted)'}}>{new Date(r.created_at).toLocaleDateString()}</td>
                        <td>
                          {(!r.status || r.status === 'PENDING') ? (
                            <div style={{display:'flex', flexDirection:'column', gap:6, minWidth:150}}>
                              <input
                                type="text"
                                className="form-input"
                                style={{padding:'4px 8px', fontSize:'0.75rem'}}
                                placeholder="Admin note (optional)"
                                value={reportNotes[r.id] || ''}
                                onChange={e => setReportNotes({ ...reportNotes, [r.id]: e.target.value })}
                              />
                              <div style={{display:'flex', gap:4}}>
                                <button
                                  className="btn btn-danger btn-sm"
                                  style={{flex:1, fontSize:'0.72rem', padding:'4px 6px', justifyContent:'center'}}
                                  disabled={reportActionLoading === r.id}
                                  onClick={() => handleResolveReport(r.id, 'TAKE_DOWN')}
                                >
                                  🚫 Take Down
                                </button>
                                <button
                                  className="btn btn-outline btn-sm"
                                  style={{flex:1, fontSize:'0.72rem', padding:'4px 6px', justifyContent:'center'}}
                                  disabled={reportActionLoading === r.id}
                                  onClick={() => handleResolveReport(r.id, 'DISMISS')}
                                >
                                  Dismiss
                                </button>
                              </div>
                            </div>
                          ) : (
                            <div style={{fontSize:'0.78rem', color:'var(--text-muted)'}}>
                              {r.admin_notes || '—'}
                              <div style={{fontSize:'0.72rem'}}>{r.resolved_at ? new Date(r.resolved_at).toLocaleDateString() : ''}</div>
                            </div>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        )}
        </div>
      )}

      {/* ─── TAB 7: TREASURY & ORG BANK ACCOUNTS ─── */}
      {activeTab === 'treasury' && (
        <div>
          {/* Financial KPI summary */}
          <div style={{display:'grid', gridTemplateColumns:'repeat(auto-fit, minmax(200px,1fr))', gap:12, marginBottom:24}}>
            {[
              { emoji:'💰', label:'Gross Volume', val:`${(treasury?.financials?.gross_volume||0).toFixed(2)} ETB`, color:'#2563eb' },
              { emoji:'🏦', label:'Platform 7% Commission', val:`${(treasury?.financials?.total_commission||0).toFixed(2)} ETB`, color:'#dc2626' },
              { emoji:'✍️', label:'Author 93% Royalties', val:`${(treasury?.financials?.total_royalties||0).toFixed(2)} ETB`, color:'#16a34a' },
              { emoji:'🔄', label:'Total Transactions', val:(treasury?.financials?.total_transactions||0), color:'#7c3aed' },
            ].map(k => (
              <div key={k.label} className="card stat-card" style={{margin:0}}>
                <div className="stat-value" style={{color:k.color, fontSize:'1.4rem'}}>{k.emoji} {k.val}</div>
                <div className="stat-label">{k.label}</div>
              </div>
            ))}
          </div>

          {/* Provider breakdown */}
          <div className="grid-2" style={{marginBottom:24}}>
            {[
              { name:'Telebirr', emoji:'📱', count: treasury?.financials?.telebirr_count||0, volume: treasury?.financials?.telebirr_volume||0, commission: treasury?.financials?.telebirr_commission||0, color:'#7c3aed' },
              { name:'CBE Birr', emoji:'🏦', count: treasury?.financials?.cbe_count||0, volume: treasury?.financials?.cbe_volume||0, commission: treasury?.financials?.cbe_commission||0, color:'#059669' },
            ].map(p => (
              <div key={p.name} className="card" style={{margin:0}}>
                <div style={{fontWeight:700, fontSize:'1.05rem', marginBottom:12}}>{p.emoji} {p.name}</div>
                <div style={{display:'flex', flexDirection:'column', gap:6, fontSize:'0.9rem'}}>
                  <div style={{display:'flex', justifyContent:'space-between'}}>
                    <span style={{color:'var(--text-muted)'}}>Transactions</span>
                    <strong>{p.count}</strong>
                  </div>
                  <div style={{display:'flex', justifyContent:'space-between'}}>
                    <span style={{color:'var(--text-muted)'}}>Volume</span>
                    <strong>{p.volume.toFixed(2)} ETB</strong>
                  </div>
                  <div style={{display:'flex', justifyContent:'space-between'}}>
                    <span style={{color:'#dc2626'}}>7% Commission Received</span>
                    <strong style={{color:'#dc2626'}}>{p.commission.toFixed(2)} ETB</strong>
                  </div>
                </div>
              </div>
            ))}
          </div>

          {/* Org bank account settings */}
          <div className="card">
            <div style={{display:'flex', justifyContent:'space-between', alignItems:'center', gap:12, flexWrap:'wrap', marginBottom:20}}>
              <div>
                <div className="section-title" style={{fontSize:'1.1rem'}}>🏦 Organizational Bank Accounts</div>
                <div style={{color:'var(--text-muted)', fontSize:'0.85rem', marginTop:4}}>
                  These accounts receive the 7% platform commission on every book sale.
                </div>
              </div>
              <button className="btn btn-outline btn-sm" onClick={() => { setTreasuryEdit(!treasuryEdit); setTreasuryForm(treasury?.settings || {}) }}>
                {treasuryEdit ? '✕ Cancel' : '✏️ Edit'}
              </button>
            </div>

            {treasuryEdit ? (
              <form onSubmit={handleSaveTreasury} className="grid-2">
                <div>
                  <label style={{display:'block', marginBottom:6, fontWeight:600, fontSize:'0.88rem'}}>CBE Account Number</label>
                  <input className="form-input" value={treasuryForm.cbe_account||''} onChange={e => setTreasuryForm(f=>({...f,cbe_account:e.target.value}))} placeholder="e.g. 1000528841817" />
                </div>
                <div>
                  <label style={{display:'block', marginBottom:6, fontWeight:600, fontSize:'0.88rem'}}>CBE Account Name</label>
                  <input className="form-input" value={treasuryForm.cbe_account_name||''} onChange={e => setTreasuryForm(f=>({...f,cbe_account_name:e.target.value}))} placeholder="e.g. GETSE Platform" />
                </div>
                <div>
                  <label style={{display:'block', marginBottom:6, fontWeight:600, fontSize:'0.88rem'}}>Telebirr Merchant Phone</label>
                  <input className="form-input" value={treasuryForm.telebirr_phone||''} onChange={e => setTreasuryForm(f=>({...f,telebirr_phone:e.target.value}))} placeholder="e.g. 0960595758" />
                </div>
                <div>
                  <label style={{display:'block', marginBottom:6, fontWeight:600, fontSize:'0.88rem'}}>Telebirr Merchant Name</label>
                  <input className="form-input" value={treasuryForm.telebirr_merchant_name||''} onChange={e => setTreasuryForm(f=>({...f,telebirr_merchant_name:e.target.value}))} placeholder="e.g. GETSE Marketplace" />
                </div>
                <div>
                  <label style={{display:'block', marginBottom:6, fontWeight:600, fontSize:'0.88rem'}}>Platform Commission %</label>
                  <input className="form-input" type="number" min={1} max={30} value={treasuryForm.platform_commission_pct||7} onChange={e => setTreasuryForm(f=>({...f,platform_commission_pct:e.target.value}))} />
                </div>
                <div>
                  <label style={{display:'block', marginBottom:6, fontWeight:600, fontSize:'0.88rem'}}>Max Book Base Price Limit (ETB)</label>
                  <input className="form-input" type="number" min={20} max={10000} value={treasuryForm.max_book_price||500} onChange={e => setTreasuryForm(f=>({...f,max_book_price:e.target.value}))} />
                </div>
                <div>
                  <label style={{display:'block', marginBottom:6, fontWeight:600, fontSize:'0.88rem'}}>Tax Rate % (Auto-Added to Books)</label>
                  <input className="form-input" type="number" min={0} max={50} value={treasuryForm.tax_rate_pct??15} onChange={e => setTreasuryForm(f=>({...f,tax_rate_pct:e.target.value}))} />
                </div>
                <div style={{display:'flex', alignItems:'flex-end'}}>
                  <button type="submit" className="btn btn-primary" disabled={treasurySaving}>
                    {treasurySaving ? 'Saving…' : '💾 Save Settings'}
                  </button>
                </div>
              </form>
            ) : (
              <div className="grid-2" style={{gap:20}}>
                <div style={{padding:'16px', background:'#f8fafc', borderRadius:10}}>
                  <div style={{fontWeight:700, marginBottom:12, display:'flex', alignItems:'center', gap:8}}>
                    <span className="badge badge-provider-cbe">CBE BIRR</span> Commercial Bank of Ethiopia
                  </div>
                  <div style={{display:'flex', flexDirection:'column', gap:6, fontSize:'0.9rem'}}>
                    <div><span style={{color:'var(--text-muted)'}}>Account Number: </span><strong style={{fontFamily:'monospace'}}>{treasury?.settings?.cbe_account || '1000528841817'}</strong></div>
                    <div><span style={{color:'var(--text-muted)'}}>Account Name: </span><strong>{treasury?.settings?.cbe_account_name || 'GETSE Platform'}</strong></div>
                  </div>
                </div>
                <div style={{padding:'16px', background:'#f8fafc', borderRadius:10}}>
                  <div style={{fontWeight:700, marginBottom:12, display:'flex', alignItems:'center', gap:8}}>
                    <span className="badge badge-provider-telebirr">TELEBIRR</span> Ethio Telecom Telebirr
                  </div>
                  <div style={{display:'flex', flexDirection:'column', gap:6, fontSize:'0.9rem'}}>
                    <div><span style={{color:'var(--text-muted)'}}>Merchant Phone: </span><strong style={{fontFamily:'monospace'}}>{treasury?.settings?.telebirr_phone || '0960595758'}</strong></div>
                    <div><span style={{color:'var(--text-muted)'}}>Merchant Name: </span><strong>{treasury?.settings?.telebirr_merchant_name || 'GETSE Marketplace'}</strong></div>
                  </div>
                </div>
                <div style={{padding:'12px 16px', background:'#fef9c3', borderRadius:8, border:'1px solid #fde68a'}}>
                  <span style={{fontWeight:700, color:'#854d0e'}}>⚙️ Platform Commission Rate: </span>
                  <strong style={{color:'#92400e', fontSize:'1.1rem'}}>{treasury?.settings?.platform_commission_pct || 7}%</strong>
                  <span style={{color:'#92400e', fontSize:'0.85rem', marginLeft:8}}>per sale deposited to org accounts above</span>
                </div>
                <div style={{padding:'12px 16px', background:'#dcfce7', borderRadius:8, border:'1px solid #86efac'}}>
                  <span style={{fontWeight:700, color:'#166534'}}>⚖️ Market Price Limit &amp; Tax: </span>
                  <strong style={{color:'#14532d', fontSize:'1.05rem'}}>Max {treasury?.settings?.max_book_price || 500} ETB</strong>
                  <span style={{color:'#166534', fontSize:'0.85rem', marginLeft:8}}>+{treasury?.settings?.tax_rate_pct ?? 15}% Tax added on all books</span>
                </div>
              </div>
            )}
          </div>
        </div>
      )}

      {activeTab === 'withdrawals' && (
        <div className="card">
          <div className="admin-card-header" style={{marginBottom:16}}>
            <div>
              <div className="section-title" style={{fontSize:'1.15rem'}}>💸 Author Withdrawal Requests</div>
              <div style={{color:'var(--text-muted)', fontSize:'0.85rem', marginTop:2}}>
                Approve payouts via Chapa Transfer API or record manual Telebirr / CBE transfers.
              </div>
            </div>
            <select
              className="admin-select"
              value={withdrawalFilter}
              onChange={e => setWithdrawalFilter(e.target.value)}
            >
              <option value="ALL">All ({withdrawals.length})</option>
              <option value="PENDING">Pending ({withdrawals.filter(w => w.status === 'PENDING').length})</option>
              <option value="PAID">Paid ({withdrawals.filter(w => w.status === 'PAID').length})</option>
              <option value="REJECTED">Rejected ({withdrawals.filter(w => w.status === 'REJECTED').length})</option>
            </select>
          </div>

          {withdrawals.filter(w => withdrawalFilter === 'ALL' || w.status === withdrawalFilter).length === 0 ? (
            <div style={{textAlign:'center', color:'var(--text-muted)', padding:36}}>
              💸 No author withdrawal requests yet.
            </div>
          ) : (
            <div className="table-responsive">
              <table className="table">
                <thead>
                  <tr>
                    <th>#</th>
                    <th>Author</th>
                    <th>Channel</th>
                    <th>Account</th>
                    <th>Amount</th>
                    <th>Status</th>
                    <th>Date</th>
                    <th>Action / Ref</th>
                  </tr>
                </thead>
                <tbody>
                  {withdrawals
                    .filter(w => withdrawalFilter === 'ALL' || w.status === withdrawalFilter)
                    .map(w => (
                      <tr key={w.id} style={{verticalAlign:'top'}}>
                        <td>{w.id}</td>
                        <td>
                          <strong>{w.author_name}</strong>
                          <div style={{fontSize:'0.72rem', color:'var(--text-muted)'}}>{w.author_email}</div>
                        </td>
                        <td><strong>{w.channel}</strong></td>
                        <td><code>{w.account_number}</code></td>
                        <td><strong style={{color:'#16a34a'}}>{parseFloat(w.amount).toFixed(2)} ETB</strong></td>
                        <td>
                          <span style={{
                            padding:'3px 8px', borderRadius:999, fontSize:'0.72rem', fontWeight:700,
                            background: w.status === 'PAID' ? '#dcfce7' : w.status === 'REJECTED' ? '#fee2e2' : '#fef9c3',
                            color: w.status === 'PAID' ? '#166534' : w.status === 'REJECTED' ? '#991b1b' : '#854d0e',
                          }}>
                            {w.status}
                          </span>
                        </td>
                        <td style={{fontSize:'0.8rem', color:'var(--text-muted)'}}>{new Date(w.created_at).toLocaleString()}</td>
                        <td>
                          {w.status === 'PENDING' ? (
                            <div style={{display:'flex', flexDirection:'column', gap:6, minWidth:210}}>
                              <input
                                type="text"
                                className="form-input"
                                style={{padding:'4px 8px', fontSize:'0.75rem'}}
                                placeholder="Bank/Telebirr ref or note"
                                value={withdrawalNotes[w.id] || ''}
                                onChange={e => setWithdrawalNotes({ ...withdrawalNotes, [w.id]: e.target.value })}
                              />
                              <div style={{display:'flex', gap:4, flexWrap:'wrap'}}>
                                <button
                                  className="btn btn-primary btn-sm"
                                  style={{fontSize:'0.72rem', padding:'4px 8px'}}
                                  disabled={withdrawalActionLoading === w.id}
                                  onClick={() => handleProcessWithdrawal(w.id, 'APPROVE_CHAPA')}
                                >
                                  ⚡ Pay via Chapa
                                </button>
                                <button
                                  className="btn btn-success btn-sm"
                                  style={{fontSize:'0.72rem', padding:'4px 8px'}}
                                  disabled={withdrawalActionLoading === w.id}
                                  onClick={() => handleProcessWithdrawal(w.id, 'APPROVE_MANUAL')}
                                >
                                  ✓ Mark Paid
                                </button>
                                <button
                                  className="btn btn-danger btn-sm"
                                  style={{fontSize:'0.72rem', padding:'4px 8px'}}
                                  disabled={withdrawalActionLoading === w.id}
                                  onClick={() => handleProcessWithdrawal(w.id, 'REJECT')}
                                >
                                  ✕ Reject
                                </button>
                              </div>
                            </div>
                          ) : (
                            <div style={{fontSize:'0.78rem', color:'var(--text-muted)'}}>
                              {w.payout_method && <div><strong>{w.payout_method}</strong></div>}
                              {w.payout_ref && <div><code>{w.payout_ref}</code></div>}
                              {w.admin_note && <div>{w.admin_note}</div>}
                            </div>
                          )}
                        </td>
                      </tr>
                    ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {activeTab === 'audit' && (() => {
        const AUDIT_SECTIONS = [
          { id: 'ALL', label: 'All Sections', icon: '📜', color: '#1e293b', bg: '#f1f5f9' },
          { id: 'AUTH', label: 'Authentication', icon: '🔐', color: '#1d4ed8', bg: '#dbeafe' },
          { id: 'PAYMENTS', label: 'Payments & Wallet', icon: '💳', color: '#15803d', bg: '#dcfce7' },
          { id: 'WITHDRAWALS', label: 'Author Withdrawals', icon: '💸', color: '#047857', bg: '#d1fae5' },
          { id: 'BOOKS', label: 'Books & DRM Reads', icon: '📚', color: '#6d28d9', bg: '#ede9fe' },
          { id: 'MODERATION', label: 'EIPA & Moderation', icon: '🛡️', color: '#b45309', bg: '#fef3c7' },
          { id: 'AUTHOR', label: 'Author Actions', icon: '✍️', color: '#0f766e', bg: '#ccfbf1' },
          { id: 'ADMIN', label: 'Admin Controls', icon: '⚙️', color: '#be123c', bg: '#ffe4e6' },
          { id: 'REVIEWS', label: 'Reviews', icon: '⭐', color: '#a16207', bg: '#fef9c3' },
          { id: 'SYSTEM', label: 'System / Other', icon: '🖥️', color: '#475569', bg: '#e2e8f0' },
        ]
        const sectionMeta = (sec) => AUDIT_SECTIONS.find(s => s.id === sec) || AUDIT_SECTIONS[AUDIT_SECTIONS.length - 1]
        const statusColors = {
          SUCCESS: { bg: '#dcfce7', color: '#166534' },
          WARNING: { bg: '#fef3c7', color: '#92400e' },
          FAILED: { bg: '#fee2e2', color: '#991b1b' },
        }

        return (
          <div>
            {/* Section Selector Grid */}
            <div style={{display:'grid', gridTemplateColumns:'repeat(auto-fill, minmax(175px, 1fr))', gap:10, marginBottom:18}}>
              {AUDIT_SECTIONS.map(sec => {
                const count = sec.id === 'ALL' ? (auditData.totalAll || 0) : (auditData.sectionCounts?.[sec.id] || 0)
                const isSelected = auditSection === sec.id
                return (
                  <button
                    key={sec.id}
                    type="button"
                    onClick={() => { setAuditSection(sec.id); setAuditPage(1) }}
                    className="card"
                    style={{
                      margin:0,
                      padding:'12px 14px',
                      textAlign:'left',
                      cursor:'pointer',
                      border: isSelected ? `2px solid ${sec.color}` : '1px solid var(--border)',
                      background: isSelected ? sec.bg : 'var(--surface)',
                      transition:'all 0.15s ease',
                    }}
                  >
                    <div style={{display:'flex', justifyContent:'space-between', alignItems:'center', marginBottom:4}}>
                      <span style={{fontSize:'1.15rem'}}>{sec.icon}</span>
                      <span style={{
                        fontSize:'0.78rem', fontWeight:800, padding:'2px 8px', borderRadius:999,
                        background: isSelected ? sec.color : sec.bg,
                        color: isSelected ? '#fff' : sec.color,
                      }}>
                        {count}
                      </span>
                    </div>
                    <div style={{fontWeight:700, fontSize:'0.84rem', color: isSelected ? sec.color : 'var(--text)'}}>
                      {sec.label}
                    </div>
                  </button>
                )
              })}
            </div>

            {/* Filter Toolbar + Export */}
            <div className="card">
              <div className="admin-card-header" style={{marginBottom:14, flexWrap:'wrap', gap:10}}>
                <div>
                  <div className="section-title" style={{fontSize:'1.15rem'}}>
                    {sectionMeta(auditSection).icon} {sectionMeta(auditSection).label} Audit Trail
                  </div>
                  <div style={{color:'var(--text-muted)', fontSize:'0.83rem', marginTop:2}}>
                    Every authentication, payment, withdrawal, book, moderation, and admin action is recorded chronologically.
                  </div>
                </div>
                <div style={{display:'flex', gap:8}}>
                  <button type="button" className="btn btn-outline btn-sm" onClick={() => loadAuditLogs()}>
                    🔄 Refresh
                  </button>
                  <button type="button" className="btn btn-primary btn-sm" onClick={handleExportAuditCsv}>
                    📥 Export CSV
                  </button>
                </div>
              </div>

              <div className="admin-toolbar" style={{flexWrap:'wrap', gap:8, marginBottom:16}}>
                <div className="admin-search-box" style={{minWidth:220, flex:1}}>
                  <input
                    type="text"
                    className="admin-search-input"
                    placeholder="Search actor, action, summary, target ID, IP..."
                    value={auditSearch}
                    onChange={e => setAuditSearch(e.target.value)}
                    onKeyDown={e => { if (e.key === 'Enter') { setAuditPage(1); loadAuditLogs({ page: 1 }) } }}
                  />
                </div>
                <button
                  type="button"
                  className="btn btn-outline btn-sm"
                  onClick={() => { setAuditPage(1); loadAuditLogs({ page: 1 }) }}
                >
                  Search
                </button>
                <select className="admin-select" value={auditStatus} onChange={e => { setAuditStatus(e.target.value); setAuditPage(1) }}>
                  <option value="ALL">All Statuses</option>
                  <option value="SUCCESS">SUCCESS ({auditData.statusCounts?.SUCCESS || 0})</option>
                  <option value="WARNING">WARNING ({auditData.statusCounts?.WARNING || 0})</option>
                  <option value="FAILED">FAILED ({auditData.statusCounts?.FAILED || 0})</option>
                </select>
                <select className="admin-select" value={auditRole} onChange={e => { setAuditRole(e.target.value); setAuditPage(1) }}>
                  <option value="ALL">All Roles</option>
                  <option value="ADMIN">ADMIN</option>
                  <option value="AUTHOR">AUTHOR</option>
                  <option value="READER">READER</option>
                  <option value="PUBLIC">PUBLIC</option>
                </select>
                <input
                  type="date"
                  className="admin-select"
                  title="From date"
                  value={auditDateFrom}
                  onChange={e => { setAuditDateFrom(e.target.value); setAuditPage(1) }}
                />
                <input
                  type="date"
                  className="admin-select"
                  title="To date"
                  value={auditDateTo}
                  onChange={e => { setAuditDateTo(e.target.value); setAuditPage(1) }}
                />
              </div>

              {auditLoading ? (
                <div className="loading"><div className="spinner" /></div>
              ) : (auditData.logs || []).length === 0 ? (
                <div style={{textAlign:'center', color:'var(--text-muted)', padding:36}}>
                  📜 No audit log events match the selected filters.
                </div>
              ) : (
                <>
                  <div className="table-responsive">
                    <table className="table">
                      <thead>
                        <tr>
                          <th>Time</th>
                          <th>Section</th>
                          <th>Action</th>
                          <th>Status</th>
                          <th>Actor</th>
                          <th>Target</th>
                          <th>Summary</th>
                          <th>IP / Route</th>
                          <th>Details</th>
                        </tr>
                      </thead>
                      <tbody>
                        {auditData.logs.map(log => {
                          const sMeta = sectionMeta(log.section)
                          const stColor = statusColors[log.status] || statusColors.SUCCESS
                          return (
                            <tr key={log.id} style={{verticalAlign:'top'}}>
                              <td style={{fontSize:'0.78rem', color:'var(--text-muted)', whiteSpace:'nowrap'}}>
                                {new Date(log.created_at).toLocaleString()}
                              </td>
                              <td>
                                <span style={{
                                  display:'inline-flex', alignItems:'center', gap:4,
                                  padding:'3px 8px', borderRadius:999, fontSize:'0.72rem', fontWeight:700,
                                  background: sMeta.bg, color: sMeta.color, whiteSpace:'nowrap',
                                }}>
                                  <span>{sMeta.icon}</span>
                                  <span>{log.section}</span>
                                </span>
                              </td>
                              <td><code style={{fontSize:'0.74rem'}}>{log.action}</code></td>
                              <td>
                                <span style={{
                                  padding:'2px 8px', borderRadius:999, fontSize:'0.72rem', fontWeight:700,
                                  background: stColor.bg, color: stColor.color,
                                }}>
                                  {log.status}
                                </span>
                              </td>
                              <td>
                                <div style={{fontWeight:600, fontSize:'0.83rem'}}>{log.actor_name || 'System'}</div>
                                <div style={{fontSize:'0.72rem', color:'var(--text-muted)'}}>
                                  {log.actor_role}{log.actor_email ? ` · ${log.actor_email}` : ''}
                                </div>
                              </td>
                              <td style={{fontSize:'0.76rem', color:'var(--text-muted)'}}>
                                {log.target_type ? `${log.target_type}${log.target_id ? ` #${log.target_id}` : ''}` : '—'}
                              </td>
                              <td style={{fontSize:'0.83rem', maxWidth:280}}>{log.summary}</td>
                              <td style={{fontSize:'0.72rem', color:'var(--text-muted)'}}>
                                {log.ip_address && <div>{log.ip_address}</div>}
                                {log.path && <code>{log.method} {log.path}</code>}
                              </td>
                              <td>
                                <button
                                  type="button"
                                  className="btn btn-outline btn-sm"
                                  style={{fontSize:'0.72rem', padding:'3px 8px'}}
                                  onClick={() => setSelectedAuditLog(log)}
                                >
                                  Inspect
                                </button>
                              </td>
                            </tr>
                          )
                        })}
                      </tbody>
                    </table>
                  </div>

                  {/* Pagination */}
                  <div style={{display:'flex', justifyContent:'space-between', alignItems:'center', marginTop:14, flexWrap:'wrap', gap:10}}>
                    <div style={{fontSize:'0.82rem', color:'var(--text-muted)'}}>
                      Showing page {auditData.page} of {auditData.totalPages} ({auditData.total} matching events)
                    </div>
                    <div style={{display:'flex', gap:8}}>
                      <button
                        type="button"
                        className="btn btn-outline btn-sm"
                        disabled={auditPage <= 1}
                        onClick={() => setAuditPage(p => Math.max(1, p - 1))}
                      >
                        ← Previous
                      </button>
                      <button
                        type="button"
                        className="btn btn-outline btn-sm"
                        disabled={auditPage >= (auditData.totalPages || 1)}
                        onClick={() => setAuditPage(p => p + 1)}
                      >
                        Next →
                      </button>
                    </div>
                  </div>
                </>
              )}
            </div>
          </div>
        )
      })()}

      {selectedAuditLog && (
        <div className="modal-overlay" onClick={() => setSelectedAuditLog(null)}>
          <div className="modal-card" onClick={e => e.stopPropagation()} style={{maxWidth:620}}>
            <div style={{display:'flex', justifyContent:'space-between', alignItems:'center', marginBottom:12}}>
              <div className="section-title" style={{fontSize:'1.1rem'}}>
                📜 Audit Event #{selectedAuditLog.id}
              </div>
              <button className="btn btn-outline btn-sm" onClick={() => setSelectedAuditLog(null)}>✕</button>
            </div>
            <div style={{display:'grid', gap:8, fontSize:'0.88rem', marginBottom:14}}>
              <div><strong>Timestamp:</strong> {new Date(selectedAuditLog.created_at).toLocaleString()}</div>
              <div><strong>Section:</strong> <code>{selectedAuditLog.section}</code> · <strong>Action:</strong> <code>{selectedAuditLog.action}</code> · <strong>Status:</strong> <code>{selectedAuditLog.status}</code></div>
              <div><strong>Actor:</strong> {selectedAuditLog.actor_name || 'System'} ({selectedAuditLog.actor_role}) {selectedAuditLog.actor_email ? `— ${selectedAuditLog.actor_email}` : ''}</div>
              <div><strong>Target:</strong> {selectedAuditLog.target_type || '—'} {selectedAuditLog.target_id ? `#${selectedAuditLog.target_id}` : ''}</div>
              <div><strong>HTTP Route:</strong> <code>{selectedAuditLog.method || 'INTERNAL'} {selectedAuditLog.path || ''}</code></div>
              <div><strong>IP Address:</strong> <code>{selectedAuditLog.ip_address || '—'}</code></div>
              <div><strong>Summary:</strong> {selectedAuditLog.summary}</div>
            </div>
            <div>
              <strong style={{fontSize:'0.85rem'}}>Event Metadata (Sanitized):</strong>
              <pre style={{
                marginTop:6, padding:12, borderRadius:8, background:'#0f172a', color:'#e2e8f0',
                fontSize:'0.78rem', maxHeight:240, overflow:'auto',
              }}>
                {JSON.stringify(selectedAuditLog.metadata || {}, null, 2)}
              </pre>
            </div>
          </div>
        </div>
      )}

      {activeTab === 'settings' && (
        <SettingsPanel />
      )}

      {inspectBook && (
        <div className="modal-overlay" onClick={() => setInspectBook(null)}>
          <div className="modal-card" onClick={e => e.stopPropagation()} style={{maxWidth:600}}>
            <div style={{display:'flex', justifyContent:'space-between', alignItems:'flex-start', marginBottom:16}}>
              <div className="section-title" style={{fontSize:'1.2rem'}}>{inspectBook.title}</div>
              <button className="btn btn-outline btn-sm" onClick={() => setInspectBook(null)}>✕</button>
            </div>

            <div className="grid-book-inspect" style={{marginBottom:20}}>
              {inspectBook.cover_image_url ? (
                <img
                  src={inspectBook.cover_image_url}
                  alt={inspectBook.title}
                  style={{width:'100%', height:160, objectFit:'cover', borderRadius:8}}
                  onError={e => { e.target.style.display = 'none' }}
                />
              ) : (
                <div style={{width:'100%', height:160, background:'#e2e8f0', borderRadius:8, display:'flex', alignItems:'center', justifyContent:'center', fontSize:'2rem'}}>📖</div>
              )}
              <div style={{display:'flex', flexDirection:'column', gap:8}}>
                <div><strong>Author:</strong> {inspectBook.author_name} ({inspectBook.author_email})</div>
                <div><strong>Language:</strong> <span className="badge badge-green">{inspectBook.language}</span></div>
                <div><strong>Price:</strong> {inspectBook.price} ETB</div>
                <div><strong>Total Sales:</strong> {inspectBook.total_purchases || 0} copies</div>
                <div><strong>Published:</strong> {new Date(inspectBook.published_at).toLocaleString()}</div>
              </div>
            </div>

            {inspectBook.description && (
              <div style={{marginBottom:16}}>
                <strong>Description:</strong>
                <p style={{color:'#4b5563', fontSize:'0.9rem', marginTop:4, maxHeight:100, overflowY:'auto'}}>
                  {inspectBook.description}
                </p>
              </div>
            )}

            <div style={{padding:'14px', background:'#f8fafc', borderRadius:8, marginBottom:20}}>
              <div style={{fontWeight:600, marginBottom:8}}>Intellectual Property & EIPA Certification:</div>
              <div style={{display:'flex', flexDirection:'column', gap:8, fontSize:'0.88rem'}}>
                <div>
                  <strong>EIPA Reg Number: </strong>
                  <code>{inspectBook.eipa_reg_number || 'Not registered'}</code>
                </div>
                <div>
                  <strong>EIPA Status: </strong>
                  <span style={{
                    padding:'2px 8px', borderRadius:999, fontSize:'0.75rem', fontWeight:700,
                    background: inspectBook.eipa_status === 'EIPA_VERIFIED' ? '#dbeafe' : '#fef9c3',
                    color: inspectBook.eipa_status === 'EIPA_VERIFIED' ? '#1d4ed8' : '#854d0e',
                  }}>
                    {inspectBook.eipa_status || 'PENDING'}
                  </span>
                </div>
                <div>
                  <strong>EIPA Certificate Document: </strong>
                  {inspectBook.eipa_doc_url || inspectBook.patent_url ? (
                    <a href={inspectBook.eipa_doc_url || inspectBook.patent_url} target="_blank" rel="noopener noreferrer" style={{color:'var(--primary)', fontWeight:600}}>
                      {inspectBook.eipa_doc_url || inspectBook.patent_url} ↗
                    </a>
                  ) : (
                    <span style={{color:'#ef4444'}}>Not submitted</span>
                  )}
                </div>
                <div>
                  <strong>Book File: </strong>
                  {(inspectBook.is_free || parseFloat(inspectBook.price || 0) <= 0) ? (
                    <a href={inspectBook.file_url} target="_blank" rel="noopener noreferrer" style={{color:'var(--primary)', fontWeight:600}}>
                      {inspectBook.file_url} ↗
                    </a>
                  ) : (
                    <span style={{color:'#b45309', fontWeight:600}}>
                      🔒 Protected Paid Book (Download disabled for authors &amp; readers)
                    </span>
                  )}
                </div>
              </div>
            </div>

            <div style={{display:'flex', justifyContent:'flex-end', gap:10}}>
              <button
                className="btn btn-danger btn-sm"
                onClick={() => deleteBook(inspectBook.id, inspectBook.title)}
              >
                Delete Book
              </button>
              <button className="btn btn-outline btn-sm" onClick={() => setInspectBook(null)}>
                Close
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}



// ─── Reusable Translator Widget (for Readers, Authors, and In-Book Reader) ───
function ReaderTranslatorWidget({ compact = false }) {
  const [text, setText] = useState('')
  const [sourceLang, setSourceLang] = useState('Amharic')
  const [targetLang, setTargetLang] = useState('English')
  const [tone, setTone] = useState('Literary')
  const [result, setResult] = useState(null)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')

  const swapLanguages = () => {
    setSourceLang(targetLang)
    setTargetLang(sourceLang)
  }

  const translateNow = async (e) => {
    e.preventDefault()
    if (!text.trim()) return
    setError('')
    setResult(null)
    setLoading(true)
    try {
      const res = await api.post('/ai/writing-assistant', {
        text: text.trim(),
        action: 'translate',
        sourceLang,
        targetLang,
        tone,
      })
      setResult(res.data)
    } catch (err) {
      setError(err.response?.data?.message || 'Translation failed. Please try again.')
    } finally {
      setLoading(false)
    }
  }

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
      <form onSubmit={translateNow} style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
        <div className={compact ? 'translator-lang-bar-compact' : 'translator-lang-bar'} style={{
          background: '#f0fdf4',
          padding: 10,
          borderRadius: 8,
          border: '1px solid #bbf7d0',
        }}>
          <div>
            <label className="form-label" style={{ fontSize: '0.75rem', marginBottom: 4 }}>From</label>
            <select className="form-input form-select" value={sourceLang} onChange={e => setSourceLang(e.target.value)} style={{ padding: '6px 8px', fontSize: '0.82rem' }}>
              <option value="Amharic">Amharic (አማርኛ)</option>
              <option value="English">English</option>
              <option value="Afaan Oromo">Afaan Oromo</option>
              <option value="Tigrinya">Tigrinya (ትግርኛ)</option>
            </select>
          </div>
          <button
            type="button"
            className="btn btn-outline btn-sm"
            onClick={swapLanguages}
            title="Swap languages"
            style={{ padding: '6px 10px' }}
          >
            ⇄
          </button>
          <div>
            <label className="form-label" style={{ fontSize: '0.75rem', marginBottom: 4 }}>To</label>
            <select className="form-input form-select" value={targetLang} onChange={e => setTargetLang(e.target.value)} style={{ padding: '6px 8px', fontSize: '0.82rem' }}>
              <option value="English">English</option>
              <option value="Amharic">Amharic (አማርኛ)</option>
              <option value="Afaan Oromo">Afaan Oromo</option>
              <option value="Tigrinya">Tigrinya (ትግርኛ)</option>
            </select>
          </div>
          {!compact && (
            <div>
              <label className="form-label" style={{ fontSize: '0.75rem', marginBottom: 4 }}>Tone</label>
              <select className="form-input form-select" value={tone} onChange={e => setTone(e.target.value)} style={{ padding: '6px 8px', fontSize: '0.82rem' }}>
                <option value="Literary">Literary</option>
                <option value="Poetic">Poetic</option>
                <option value="Formal">Formal</option>
              </select>
            </div>
          )}
        </div>

        <textarea
          className="form-input"
          rows={compact ? 3 : 5}
          value={text}
          onChange={e => setText(e.target.value)}
          placeholder="Type or paste any word, sentence, or passage from your book..."
          required
          style={{ resize: 'vertical', fontSize: '0.88rem' }}
        />

        <div style={{ display: 'flex', gap: 8 }}>
          <button type="submit" className="btn btn-primary btn-sm" disabled={loading} style={{ flex: 1, justifyContent: 'center', padding: '10px 14px' }}>
            {loading ? 'Translating...' : '🌐 Translate Every Word & Phrase'}
          </button>
          {!compact && (
            <button
              type="button"
              className="btn btn-outline btn-sm"
              onClick={() => {
                setSourceLang('Amharic')
                setTargetLang('English')
                setText('ፀሐይ በደብረ ታቦር ሰንሰለታማ ተራሮች ጀርባ ቀስ እያለች ስትጠልቅ።')
              }}
            >
              Sample
            </button>
          )}
        </div>
      </form>

      {error && <div className="alert alert-error">{error}</div>}

      {result && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
          {result.full_translation && (
            <div style={{ background: '#f0fdf4', border: '1.5px solid #16a34a', borderRadius: 8, padding: 12 }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 4 }}>
                <span style={{ fontWeight: 700, fontSize: '0.82rem', color: '#166534' }}>Full Translation:</span>
                <button
                  type="button"
                  className="btn btn-outline btn-sm"
                  style={{ padding: '2px 8px', fontSize: '0.75rem' }}
                  onClick={() => navigator.clipboard?.writeText(result.full_translation)}
                >
                  📋 Copy
                </button>
              </div>
              <div style={{ fontSize: '0.92rem', color: '#14532d', fontWeight: 600, lineHeight: 1.55 }}>{result.full_translation}</div>
            </div>
          )}

          {result.words && result.words.length > 0 && (
            <div>
              <div style={{ fontWeight: 700, fontSize: '0.8rem', color: 'var(--primary)', marginBottom: 6 }}>
                🔤 Word-by-Word ({result.words.length} words):
              </div>
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
                {result.words.map(w => (
                  <div
                    key={w.index}
                    style={{
                      border: '1px solid #cbd5e1',
                      borderRadius: 7,
                      padding: '5px 8px',
                      background: '#f8fafc',
                      fontSize: '0.78rem',
                      lineHeight: 1.3,
                    }}
                  >
                    <div style={{ color: 'var(--text-muted)', fontWeight: 600 }}>{w.sourceWord}</div>
                    <div style={{ color: 'var(--primary)', fontWeight: 700 }}>→ {w.translatedWord}</div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {!compact && result.phrases && result.phrases.length > 0 && (
            <div style={{ overflowX: 'auto' }}>
              <table className="table" style={{ fontSize: '0.82rem' }}>
                <thead>
                  <tr>
                    <th>#</th>
                    <th>Source Phrase</th>
                    <th>Translated Phrase</th>
                  </tr>
                </thead>
                <tbody>
                  {result.phrases.map(p => (
                    <tr key={p.index}>
                      <td>{p.index}</td>
                      <td style={{ fontWeight: 600 }}>{p.sourcePhrase}</td>
                      <td style={{ color: 'var(--primary)', fontWeight: 700 }}>{p.translatedPhrase}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}
    </div>
  )
}

function TranslatorPage() {
  return (
    <div className="page container" style={{ maxWidth: 880 }}>
      <div className="section-title" style={{ marginBottom: 20 }}>🌐 GETSE Reader Translator</div>
      <div className="card">
        <ReaderTranslatorWidget />
      </div>
    </div>
  )
}

// ─── Protected In-App Reader Modal (No Download / Screenshot / Recording Deterrence) ─
function ProtectedBookReaderModal({ book, user, onClose }) {
  const [blobUrl, setBlobUrl] = useState(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [privacyShield, setPrivacyShield] = useState(false)
  const [showTranslator, setShowTranslator] = useState(false)
  const isFreeBook = Boolean(book?.is_free) || parseFloat(book?.price || 0) <= 0

  useEffect(() => {
    let active = true
    let createdUrl = null
    setLoading(true)
    setError('')
    booksApi.read(book.id)
      .then((blob) => {
        if (!active) return
        createdUrl = URL.createObjectURL(blob)
        setBlobUrl(createdUrl)
      })
      .catch((err) => {
        if (!active) return
        setError(err.response?.data?.message || 'Could not load protected book stream.')
      })
      .finally(() => {
        if (active) setLoading(false)
      })

    return () => {
      active = false
      if (createdUrl) URL.revokeObjectURL(createdUrl)
    }
  }, [book.id])

  useEffect(() => {
    if (isFreeBook) return
    let timer = null
    const triggerShield = () => {
      setPrivacyShield(true)
      if (timer) clearTimeout(timer)
    }
    const handleVisibility = () => {
      if (document.hidden) triggerShield()
      else setPrivacyShield(false)
    }
    const handleBlur = () => triggerShield()
    const handleFocus = () => {
      if (timer) clearTimeout(timer)
      timer = setTimeout(() => setPrivacyShield(false), 300)
    }
    const handleKey = (e) => {
      const k = (e.key || '').toLowerCase()
      const blockedCombo =
        e.key === 'PrintScreen' ||
        e.keyCode === 44 ||
        ((e.ctrlKey || e.metaKey) && (k === 's' || k === 'p' || k === 'u' || k === 'c')) ||
        ((e.ctrlKey || e.metaKey) && e.shiftKey && (k === 's' || k === 'i' || k === 'j' || k === 'c' || k === '3' || k === '4' || k === '5')) ||
        e.key === 'F12'
      if (blockedCombo) {
        e.preventDefault()
        e.stopPropagation()
        setPrivacyShield(true)
        if (timer) clearTimeout(timer)
        timer = setTimeout(() => setPrivacyShield(false), 2000)
      }
    }

    window.addEventListener('blur', handleBlur)
    window.addEventListener('focus', handleFocus)
    document.addEventListener('visibilitychange', handleVisibility)
    window.addEventListener('keydown', handleKey, true)
    window.addEventListener('keyup', handleKey, true)

    return () => {
      if (timer) clearTimeout(timer)
      window.removeEventListener('blur', handleBlur)
      window.removeEventListener('focus', handleFocus)
      document.removeEventListener('visibilitychange', handleVisibility)
      window.removeEventListener('keydown', handleKey, true)
      window.removeEventListener('keyup', handleKey, true)
    }
  }, [isFreeBook])

  const watermarkLabel = `${user?.email || user?.username || 'GETSE'} • PROTECTED • NO DOWNLOAD / NO CAPTURE`

  return (
    <div
      className="modal-overlay"
      onClick={onClose}
      onContextMenu={e => { if (!isFreeBook) e.preventDefault() }}
      style={{ userSelect: isFreeBook ? 'auto' : 'none', WebkitUserSelect: isFreeBook ? 'auto' : 'none' }}
    >
      <style>{`@media print { .drm-protected-reader, .drm-protected-reader * { display: none !important; visibility: hidden !important; } }`}</style>
      <div
        className="modal-card drm-protected-reader modal-card-reader"
        onClick={e => e.stopPropagation()}
        onContextMenu={e => { if (!isFreeBook) e.preventDefault() }}
      >
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 10, gap: 10, flexWrap: 'wrap' }}>
          <div style={{ minWidth: 0, flex: '1 1 200px' }}>
            <h3 style={{ margin: 0, color: 'var(--primary)', fontSize: '1.1rem' }}>
              {isFreeBook ? '📖' : '🛡️'} {book.title}
            </h3>
            <div style={{ fontSize: '0.78rem', color: isFreeBook ? '#16a34a' : '#b45309', fontWeight: 600 }}>
              {isFreeBook
                ? 'Free Book — Reading & downloading enabled'
                : 'DRM Protected Paid Book — Downloading, printing, screenshots & screen recording disabled'}
            </div>
          </div>
          <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
            <button
              type="button"
              className={showTranslator ? 'btn btn-primary btn-sm' : 'btn btn-outline btn-sm'}
              onClick={() => setShowTranslator(v => !v)}
            >
              🌐 {showTranslator ? 'Hide Translator' : 'Translate Words'}
            </button>
            <button className="btn btn-outline btn-sm" onClick={onClose}>✕ Close</button>
          </div>
        </div>

        <div className="reader-split">
          <div style={{ position: 'relative', flex: 1, background: '#0f172a', borderRadius: 10, overflow: 'hidden', border: '1px solid #334155' }}>
          {loading && (
            <div style={{ height: '100%', display: 'flex', alignItems: 'center', justifyContent: 'center', color: 'white', flexDirection: 'column', gap: 10 }}>
              <div className="spinner" />
              <span>Loading protected reader...</span>
            </div>
          )}
          {!loading && error && (
            <div style={{ padding: 24, color: '#fecaca', textAlign: 'center' }}>{error}</div>
          )}
          {!loading && !error && blobUrl && (
            <iframe
              title={book.title}
              src={`${blobUrl}${isFreeBook ? '' : '#toolbar=0&navpanes=0&scrollbar=1'}`}
              style={{
                width: '100%',
                height: '100%',
                border: 'none',
                filter: (!isFreeBook && privacyShield) ? 'blur(24px)' : 'none',
                transition: 'filter 0.15s',
              }}
            />
          )}

          {/* Dynamic semi-transparent watermark overlay for paid books */}
          {!isFreeBook && !loading && !error && (
            <div
              style={{
                position: 'absolute',
                inset: 0,
                pointerEvents: 'none',
                display: 'flex',
                flexDirection: 'column',
                justifyContent: 'space-around',
                alignItems: 'center',
                overflow: 'hidden',
                opacity: 0.14,
              }}
            >
              {[0, 1, 2].map(i => (
                <div
                  key={i}
                  style={{
                    transform: 'rotate(-24deg)',
                    fontSize: '0.95rem',
                    fontWeight: 800,
                    letterSpacing: 2,
                    color: '#ef4444',
                    whiteSpace: 'nowrap',
                  }}
                >
                  {watermarkLabel}
                </div>
              ))}
            </div>
          )}

          {/* Privacy curtain when focus lost or screenshot/capture shortcut pressed */}
          {!isFreeBook && privacyShield && (
            <div
              onClick={() => setPrivacyShield(false)}
              style={{
                position: 'absolute',
                inset: 0,
                background: 'rgba(15, 23, 42, 0.96)',
                color: '#f8fafc',
                display: 'flex',
                flexDirection: 'column',
                alignItems: 'center',
                justifyContent: 'center',
                textAlign: 'center',
                padding: 24,
                zIndex: 10,
                cursor: 'pointer',
              }}
            >
              <div style={{ fontSize: '2.5rem', marginBottom: 10 }}>🔒</div>
              <div style={{ fontWeight: 800, fontSize: '1.1rem', marginBottom: 6 }}>
                Protected Content Hidden
              </div>
              <div style={{ fontSize: '0.88rem', color: '#94a3b8', maxWidth: 420 }}>
                Screenshots, screen recording, printing, and downloading are disabled for paid books. Click here inside the reader window to resume reading.
              </div>
            </div>
          )}
          </div>

          {showTranslator && (
            <div className="reader-translator-pane">
              <div style={{ fontWeight: 800, color: 'var(--primary)', fontSize: '0.95rem', marginBottom: 8 }}>
                🌐 Reader Translator
              </div>
              <ReaderTranslatorWidget compact />
            </div>
          )}
        </div>
      </div>
    </div>
  )
}

// ─── Library Page ─────────────────────────────────────────────────────────────
function LibraryPage() {
  const { user } = useAuthCtx()
  const { lang } = useLang()
  const [books, setBooks] = useState([])
  const [recs, setRecs] = useState([])
  const [loading, setLoading] = useState(true)
  const [tab, setTab] = useState('library')
  const [readingBook, setReadingBook] = useState(null)

  useEffect(() => {
    Promise.all([purchasesApi.getLibrary(), recommendationsApi.get()])
      .then(([lib, rec]) => { setBooks(lib); setRecs(rec) })
      .catch(() => {})
      .finally(() => setLoading(false))
  }, [])

  return (
    <div className="page container">
      {readingBook && (
        <ProtectedBookReaderModal
          book={readingBook}
          user={user}
          onClose={() => setReadingBook(null)}
        />
      )}
      <div className="section-header" style={{marginBottom: 18}}>
        <div>
          <div className="section-title" style={{color:'var(--primary)'}}>{t(lang, 'my_library_title')}</div>
          <div className="section-subtitle">{t(lang, 'library_subtitle')}</div>
        </div>
        <div style={{display:'flex', gap:8, flexWrap:'wrap'}}>
          <Link to="/translator">
            <button className="btn btn-primary btn-sm">🌐 Translator</button>
          </Link>
          <Link to="/settings">
            <button className="btn btn-outline btn-sm">⚙️ Settings</button>
          </Link>
          <Link to="/catalog">
            <button className="btn btn-outline btn-sm">🔍 {t(lang, 'browse_catalog')}</button>
          </Link>
        </div>
      </div>

      {/* Dashboard Summary KPI Strip */}
      <div className="stats-grid" style={{marginBottom: 22}}>
        <div
          className="card"
          onClick={() => setTab('library')}
          style={{padding:'14px 18px', cursor:'pointer', borderLeft:'4px solid var(--primary)', display:'flex', justifyContent:'space-between', alignItems:'center'}}
        >
          <div>
            <div style={{fontSize:'0.78rem', fontWeight:700, color:'var(--text-muted)', textTransform:'uppercase'}}>{t(lang, 'my_books')}</div>
            <div style={{fontSize:'1.6rem', fontWeight:800, color:'var(--primary)'}}>{books.length}</div>
          </div>
          <span style={{fontSize:'1.8rem'}}>📚</span>
        </div>
        <div
          className="card"
          onClick={() => setTab('recs')}
          style={{padding:'14px 18px', cursor:'pointer', borderLeft:'4px solid #f59e0b', display:'flex', justifyContent:'space-between', alignItems:'center'}}
        >
          <div>
            <div style={{fontSize:'0.78rem', fontWeight:700, color:'var(--text-muted)', textTransform:'uppercase'}}>{t(lang, 'recommendations')}</div>
            <div style={{fontSize:'1.6rem', fontWeight:800, color:'#b45309'}}>{recs.length}</div>
          </div>
          <span style={{fontSize:'1.8rem'}}>✨</span>
        </div>
      </div>

      {/* Prominent, High-Contrast Dashboard Section Tabs */}
      <div className="admin-tabs" style={{marginBottom: 24}}>
        <button
          className={`admin-tab ${tab === 'library' ? 'active' : ''}`}
          style={{fontSize:'1.05rem', fontWeight:800, color: tab === 'library' ? 'var(--primary)' : '#1f2937'}}
          onClick={() => setTab('library')}
        >
          📚 {t(lang, 'my_books')}
          <span className="admin-tab-count">{books.length}</span>
        </button>
        <button
          className={`admin-tab ${tab === 'recs' ? 'active' : ''}`}
          style={{fontSize:'1.05rem', fontWeight:800, color: tab === 'recs' ? 'var(--primary)' : '#1f2937'}}
          onClick={() => setTab('recs')}
        >
          ✨ {t(lang, 'recommendations')}
          <span className="admin-tab-count">{recs.length}</span>
        </button>
      </div>

      <div style={{display:'flex', alignItems:'center', justifyContent:'space-between', marginBottom: 16}}>
        <h2 style={{margin:0, fontSize:'1.3rem', fontWeight:800, color:'var(--primary)'}}>
          {tab === 'library' ? `📚 ${t(lang, 'my_books')} (${books.length})` : `✨ ${t(lang, 'recommendations')} (${recs.length})`}
        </h2>
      </div>

      {loading ? (
        <div className="loading"><div className="spinner" /></div>
      ) : tab === 'library' ? (
        books.length === 0 ? (
          <div className="alert alert-warning">
            {t(lang, 'no_books_yet')} <Link to="/catalog" style={{color:'var(--primary)',fontWeight:600}}>{t(lang, 'browse_catalog_cta')}</Link>
          </div>
        ) : (
          <div className="books-grid">
            {books.map(book => (
              <div key={book.id} className="book-card">
                {book.cover_image_url ? (
                  <img src={book.cover_image_url} alt={book.title} className="book-cover-img" />
                ) : (
                  <div className="book-cover" style={{fontSize:'4rem'}}>{book.book_type === 'AUDIOBOOK' ? '🎧' : '📖'}</div>
                )}
                <div className="book-info">
                  <div style={{display:'flex', gap:4, flexWrap:'wrap', marginBottom:4}}>
                    {book.is_free && <span style={{background:'#dcfce7', color:'#166534', fontSize:'0.7rem', fontWeight:700, padding:'2px 7px', borderRadius:999}}>🎁 FREE</span>}
                    {book.book_type === 'AUDIOBOOK' && <span style={{background:'#f3e8ff', color:'#7e22ce', fontSize:'0.7rem', fontWeight:700, padding:'2px 7px', borderRadius:999}}>🎧 Audiobook</span>}
                    {book.book_type === 'BOTH' && <span style={{background:'#ede9fe', color:'#5b21b6', fontSize:'0.7rem', fontWeight:700, padding:'2px 7px', borderRadius:999}}>📖🎧 Both</span>}
                  </div>
                  <div className="book-title">{book.title}</div>
                  <div className="book-author" style={{display:'flex', alignItems:'center', gap:6, flexWrap:'wrap'}}>
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation()
                        setSelectedAuthor({
                          id: book.author_id,
                          username: book.author_name,
                          avatar_url: book.author_avatar_url,
                          bio: book.author_bio,
                          fayda_verified: book.author_fayda_verified,
                        })
                      }}
                      title={`View ${book.author_name}'s bio & profile`}
                      style={{
                        background:'none', border:'none', padding:0, cursor:'pointer',
                        display:'inline-flex', alignItems:'center', gap:5,
                        color:'var(--primary)', fontWeight:600, fontSize:'inherit', textAlign:'left',
                      }}
                    >
                      {book.author_avatar_url && (
                        <img
                          src={book.author_avatar_url}
                          alt={book.author_name}
                          style={{width:18, height:18, borderRadius:'50%', objectFit:'cover', flexShrink:0}}
                          onError={e => { e.target.style.display = 'none' }}
                        />
                      )}
                      <span style={{textDecoration:'underline'}}>{t(lang, 'by')} {book.author_name}</span>
                    </button>
                    {book.author_fayda_verified && (
                      <span style={{fontSize:'0.68rem', fontWeight:700, color:'#0f766e', background:'#ccfbf1', padding:'1px 6px', borderRadius:999}}>
                        🪪 Fayda Verified
                      </span>
                    )}
                  </div>
                  <div style={{marginTop:8,fontSize:'0.8rem',color:'var(--text-muted)'}}>
                    {t(lang, 'purchased_on')} {new Date(book.purchase_date).toLocaleDateString()}
                  </div>
                  {/* Audio player for audiobooks (download disabled on paid books) */}
                  {book.audio_url && (book.book_type === 'AUDIOBOOK' || book.book_type === 'BOTH') && (
                    <div
                      style={{marginTop:10, background:'#f5f3ff', borderRadius:8, padding:10, border:'1px solid #c084fc'}}
                      onContextMenu={e => { if (!book.is_free && parseFloat(book.price || 0) > 0) e.preventDefault() }}
                    >
                      <div style={{fontSize:'0.75rem', fontWeight:700, color:'#7e22ce', marginBottom:6}}>
                        🎧 Listen {(!book.is_free && parseFloat(book.price || 0) > 0) && '· 🔒 Stream Only'}
                      </div>
                      <audio
                        controls
                        controlsList={(!book.is_free && parseFloat(book.price || 0) > 0) ? 'nodownload noplaybackrate' : undefined}
                        onContextMenu={e => { if (!book.is_free && parseFloat(book.price || 0) > 0) e.preventDefault() }}
                        src={book.audio_url}
                        style={{width:'100%', height:36}}
                      >
                        Your browser does not support audio.
                      </audio>
                    </div>
                  )}
                  <div style={{display:'flex',gap:6,marginTop:10, alignItems:'center'}}>
                    {(book.book_type !== 'AUDIOBOOK') && (
                      <button
                        type="button"
                        className="btn btn-primary btn-sm"
                        style={{flex:1, justifyContent:'center'}}
                        onClick={() => setReadingBook(book)}
                      >
                        {(book.is_free || parseFloat(book.price || 0) <= 0) ? `📄 ${t(lang, 'read_now')}` : `🛡️ ${t(lang, 'read_now')}`}
                      </button>
                    )}
                    {book.book_type !== 'AUDIOBOOK' && (book.is_free || parseFloat(book.price || 0) <= 0) ? (
                      <button
                        className="btn btn-outline btn-sm"
                        style={{justifyContent:'center'}}
                        title="Download Free PDF"
                        onClick={async () => {
                          try {
                            const blob = await booksApi.download(book.id)
                            const url = URL.createObjectURL(blob)
                            const a = document.createElement('a')
                            a.href = url
                            a.download = `${book.title}.pdf`
                            a.click()
                            URL.revokeObjectURL(url)
                          } catch (err) {
                            alert(err.response?.data?.message || 'Download failed. Please try again.')
                          }
                        }}
                      >
                        📥
                      </button>
                    ) : (
                      book.book_type !== 'AUDIOBOOK' && (
                        <span
                          title="Paid books cannot be downloaded, screenshotted, or screen recorded"
                          style={{fontSize:'0.72rem', fontWeight:700, color:'#b45309', background:'#fef3c7', padding:'5px 8px', borderRadius:6, whiteSpace:'nowrap'}}
                        >
                          🔒 No Download
                        </span>
                      )
                    )}
                  </div>

                </div>
              </div>
            ))}

          </div>
        )
      ) : (
        recs.length === 0 ? (
          <div className="alert alert-warning">{t(lang, 'no_recommendations')} {t(lang, 'purchase_more')}</div>
        ) : (
          <div className="books-grid">
            {recs.map(book => (
              <div key={book.id} className="book-card">
                {book.cover_image_url ? (
                  <img src={book.cover_image_url} alt={book.title} className="book-cover-img" />
                ) : (
                  <div className="book-cover" style={{fontSize:'4rem'}}>⭐</div>
                )}
                <div className="book-info">
                  <div className="book-title">{book.title}</div>
                  <div className="book-author">by {book.author_name}</div>
                  <div className="book-price" style={{marginTop:8}}>{book.price} ETB</div>
                  <Link to="/catalog">
                    <button className="btn btn-outline btn-sm" style={{marginTop:10,width:'100%',justifyContent:'center'}}>
                      {t(lang, 'view_in_catalog')}
                    </button>
                  </Link>
                </div>
              </div>
            ))}
          </div>
        )
      )}
    </div>
  )
}

// ─── AI Writing Assistant Page (Authors — Two Dedicated Sections) ─────────────
function AIAssistantPage() {
  const { lang } = useLang()
  const navigate = useNavigate()

  // Section 1: Book Editor & Phrase-Level Translator
  const [text, setText] = useState('')
  const [action, setAction] = useState('edit')
  const [sourceLang, setSourceLang] = useState('Amharic')
  const [targetLang, setTargetLang] = useState('English')
  const [tone, setTone] = useState('Literary')
  const [result, setResult] = useState(null)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')

  // Section 2: Generate 3 Potential Book Covers from Description
  const [coverTitle, setCoverTitle] = useState('')
  const [coverGenre, setCoverGenre] = useState('Fiction')
  const [coverStyle, setCoverStyle] = useState('auto')
  const [includeTitleOverlay, setIncludeTitleOverlay] = useState(false)
  const [coverDesc, setCoverDesc] = useState('')
  const [coverResult, setCoverResult] = useState(null)
  const [coverLoading, setCoverLoading] = useState(false)
  const [regenSlot, setRegenSlot] = useState(null)
  const [coverError, setCoverError] = useState('')

  const analyze = async (e) => {
    e.preventDefault()
    setError('')
    setResult(null)
    setLoading(true)
    try {
      const res = await api.post('/ai/writing-assistant', {
        text,
        action,
        sourceLang,
        targetLang,
        tone,
      })
      setResult(res.data)
    } catch (err) {
      setError(err.response?.data?.message || 'Analysis failed. Please try again.')
    }
    setLoading(false)
  }

  const generateCovers = async (e) => {
    e.preventDefault()
    setCoverError('')
    setCoverResult(null)
    setCoverLoading(true)
    try {
      const res = await api.post('/ai/writing-assistant', {
        text: coverDesc,
        action: 'cover',
        title: coverTitle,
        genre: coverGenre,
        style: coverStyle,
        includeTitleOverlay,
      })
      setCoverResult(res.data)
    } catch (err) {
      setCoverError(err.response?.data?.message || 'Cover generation failed.')
    }
    setCoverLoading(false)
  }

  const regenerateCoverSlot = async (idx) => {
    if (!coverDesc.trim()) return
    setCoverError('')
    setRegenSlot(idx)
    try {
      const res = await api.post('/ai/writing-assistant', {
        text: coverDesc,
        action: 'cover',
        title: coverTitle,
        genre: coverGenre,
        style: coverStyle,
        includeTitleOverlay,
        slotIndex: idx,
      })
      const newImg = res.data?.images?.[0]
      const newConcept = res.data?.cover_concepts?.[0]
      if (newImg && newConcept) {
        setCoverResult(prev => {
          if (!prev) return res.data
          const images = [...(prev.images || [])]
          const concepts = [...(prev.cover_concepts || [])]
          images[idx] = newImg
          concepts[idx] = newConcept
          return {
            ...prev,
            images,
            cover_concepts: concepts,
            feedback: res.data.feedback || prev.feedback,
          }
        })
      }
    } catch (err) {
      setCoverError(err.response?.data?.message || 'Failed to regenerate this cover.')
    }
    setRegenSlot(null)
  }

  const loadSamplePhrase = () => {
    setSourceLang('Amharic')
    setTargetLang('English')
    setText('ፀሐይ በደብረ ታቦር ሰንሰለታማ ተራሮች ጀርባ ቀስ እያለች ስትጠልቅ። እውቀት የነፃነት በር ነው፤ ንባብ ደግሞ የብርሃን መንገድ ነው። ፍቅር እስከ መቃብር።')
  }

  const actions = [
    { value: 'edit', label: '✏️ Book Editor', desc: 'Polish grammar, punctuation & readability' },
    { value: 'translate', label: '🌐 Phrase Translator', desc: 'Phrase-level Amharic / EN / OM / TI' },
    { value: 'vocabulary', label: '📖 Vocabulary', desc: 'Richer, more expressive synonyms' },
    { value: 'general', label: '🔍 Full Review', desc: 'Comprehensive writing critique' },
  ]

  return (
    <div className="page container" style={{maxWidth: 1060}}>
      <div className="section-title" style={{marginBottom:24}}>🤖 {t(lang, 'ai_assistant')}</div>

      {/* ─── SECTION 1: AI BOOK EDITOR & PHRASE-LEVEL TRANSLATOR ─── */}
      <div style={{marginBottom: 14, display:'flex', alignItems:'center', gap:10, flexWrap:'wrap'}}>
        <span className="badge badge-green" style={{fontSize:'0.85rem', padding:'5px 12px'}}>Section 1</span>
        <h3 style={{margin:0, color:'var(--primary)', fontSize:'1.2rem'}}>AI Book Editor &amp; Phrase-Level Translator</h3>
      </div>

      <div className="grid-2-lg" style={{marginBottom:40}}>
        {/* Input Panel */}
        <div className="card">
          <form onSubmit={analyze}>
            <div className="form-group">
              <label className="form-label">{t(lang, 'analysis_type')}</label>
              <div style={{display:'grid', gridTemplateColumns:'1fr 1fr', gap:8, marginBottom:4}}>
                {actions.map(a => (
                  <button
                    key={a.value}
                    type="button"
                    onClick={() => { setAction(a.value); setResult(null) }}
                    className={`ai-action-btn ${action === a.value ? 'selected' : ''}`}
                  >
                    <span style={{fontWeight:600}}>{a.label}</span>
                    <span style={{fontSize:'0.75rem',opacity:0.8}}>{a.desc}</span>
                  </button>
                ))}
              </div>
            </div>

            {action === 'translate' && (
              <div className="grid-3" style={{gap:10, marginBottom:14, background:'#f0fdf4', padding:12, borderRadius:8, border:'1px solid #bbf7d0'}}>
                <div>
                  <label className="form-label" style={{fontSize:'0.78rem'}}>From</label>
                  <select className="form-input form-select" value={sourceLang} onChange={e => setSourceLang(e.target.value)}>
                    <option value="Amharic">Amharic (አማርኛ)</option>
                    <option value="English">English</option>
                    <option value="Afaan Oromo">Afaan Oromo</option>
                    <option value="Tigrinya">Tigrinya (ትግርኛ)</option>
                  </select>
                </div>
                <div>
                  <label className="form-label" style={{fontSize:'0.78rem'}}>To</label>
                  <select className="form-input form-select" value={targetLang} onChange={e => setTargetLang(e.target.value)}>
                    <option value="English">English</option>
                    <option value="Amharic">Amharic (አማርኛ)</option>
                    <option value="Afaan Oromo">Afaan Oromo</option>
                    <option value="Tigrinya">Tigrinya (ትግርኛ)</option>
                  </select>
                </div>
                <div>
                  <label className="form-label" style={{fontSize:'0.78rem'}}>Tone</label>
                  <select className="form-input form-select" value={tone} onChange={e => setTone(e.target.value)}>
                    <option value="Literary">Literary</option>
                    <option value="Poetic">Poetic</option>
                    <option value="Formal">Formal</option>
                  </select>
                </div>
              </div>
            )}

            <div className="form-group">
              <div style={{display:'flex', justifyContent:'space-between', alignItems:'center', marginBottom:6}}>
                <label className="form-label" style={{margin:0}}>
                  {action === 'translate' ? 'Source Paragraph / Phrases' : t(lang, 'paste_text')}
                </label>
                {action === 'translate' && (
                  <button type="button" onClick={loadSamplePhrase} style={{background:'none', border:'none', color:'var(--primary)', fontWeight:700, fontSize:'0.78rem'}}>
                    Load Sample Amharic
                  </button>
                )}
              </div>
              <textarea
                className="form-input"
                rows={8}
                value={text}
                onChange={e => setText(e.target.value)}
                placeholder={action === 'translate'
                  ? "Enter Amharic, English, Afaan Oromo, or Tigrinya phrases to translate phrase by phrase..."
                  : "Paste your manuscript paragraph or chapter draft here to edit & polish..."
                }
                required
                style={{resize:'vertical'}}
              />
            </div>
            <button
              className="btn btn-primary"
              style={{width:'100%',justifyContent:'center',padding:'14px'}}
              disabled={loading}
            >
              {loading ? t(lang, 'analyzing') : action === 'translate' ? '🌐 Translate Phrase-by-Phrase' : '✏️ Run AI Book Editor'}
            </button>
          </form>
        </div>

        {/* Results Panel */}
        <div className="card" style={{minHeight:340}}>
          <div style={{fontWeight:700,marginBottom:16,color:'var(--primary)',fontSize:'1.05rem'}}>
            {action === 'translate' ? '🌐 Phrase-Level Translation Output' : `✏️ ${t(lang, 'ai_feedback')}`}
          </div>
          {error && <div className="alert alert-error">{error}</div>}
          {loading && (
            <div style={{textAlign:'center',padding:'48px 0'}}>
              <div className="spinner" style={{margin:'0 auto 12px'}} />
              <p style={{color:'var(--text-muted)'}}>{t(lang, 'ai_analyzing')}</p>
            </div>
          )}
          {!loading && !result && !error && (
            <div style={{textAlign:'center',padding:'48px 0',color:'var(--text-muted)'}}>
              <div style={{fontSize:'3rem',marginBottom:12}}>{action === 'translate' ? '🌐' : '✍️'}</div>
              <p>{action === 'translate' ? 'Enter phrases on the left to view phrase-by-phrase alignment & cultural notes.' : t(lang, 'submit_for_feedback')}</p>
            </div>
          )}
          {result && (
            <div>
              <div
                style={{
                  background:'rgba(0,100,0,0.05)',
                  border:'1px solid rgba(0,100,0,0.18)',
                  borderRadius:8,
                  padding:14,
                  marginBottom:16,
                  lineHeight:1.6,
                  whiteSpace:'pre-wrap',
                  fontSize:'0.92rem'
                }}
              >
                {result.feedback}
              </div>

              {result.edited_text && (
                <div style={{marginBottom:16, background:'#f0fdf4', border:'1.5px solid #16a34a', borderRadius:8, padding:14}}>
                  <div style={{display:'flex', justifyContent:'space-between', alignItems:'center', marginBottom:8, gap:8, flexWrap:'wrap'}}>
                    <div style={{fontWeight:700, fontSize:'0.85rem', color:'#166534'}}>✓ Polished Manuscript Text:</div>
                    <div style={{display:'flex', gap:6}}>
                      <button
                        type="button"
                        className="btn btn-outline btn-sm"
                        onClick={() => navigator.clipboard?.writeText(result.edited_text)}
                      >
                        📋 Copy
                      </button>
                      <button
                        type="button"
                        className="btn btn-primary btn-sm"
                        onClick={() => navigate('/publish', { state: { description: result.edited_text } })}
                      >
                        Use in Publish →
                      </button>
                    </div>
                  </div>
                  <div style={{fontSize:'0.92rem', color:'#14532d', lineHeight:1.6, whiteSpace:'pre-wrap'}}>{result.edited_text}</div>
                </div>
              )}

              {result.full_translation && (
                <div style={{marginBottom:16, background:'#f0fdf4', border:'1.5px solid #16a34a', borderRadius:8, padding:14}}>
                  <div style={{display:'flex', justifyContent:'space-between', alignItems:'center', marginBottom:6}}>
                    <div style={{fontWeight:700, fontSize:'0.85rem', color:'#166534'}}>Full Translated Text:</div>
                    <button
                      type="button"
                      className="btn btn-outline btn-sm"
                      onClick={() => navigator.clipboard?.writeText(result.full_translation)}
                    >
                      📋 Copy
                    </button>
                  </div>
                  <div style={{fontSize:'0.95rem', color:'#14532d', fontWeight:600, lineHeight:1.6}}>{result.full_translation}</div>
                </div>
              )}

              {result.words && result.words.length > 0 && (
                <div style={{marginBottom:16}}>
                  <div style={{fontWeight:700, fontSize:'0.85rem', color:'var(--primary)', marginBottom:8}}>
                    🔤 Word-by-Word Translation ({result.words.length} words):
                  </div>
                  <div style={{display:'flex', flexWrap:'wrap', gap:8}}>
                    {result.words.map(w => (
                      <div
                        key={w.index}
                        style={{
                          border:'1px solid #cbd5e1',
                          borderRadius:8,
                          padding:'6px 10px',
                          background:'#f8fafc',
                          fontSize:'0.8rem',
                          lineHeight:1.35,
                        }}
                      >
                        <div style={{color:'var(--text-muted)', fontWeight:600}}>{w.sourceWord}</div>
                        <div style={{color:'var(--primary)', fontWeight:700}}>→ {w.translatedWord}</div>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {result.phrases && result.phrases.length > 0 && (
                <div style={{overflowX:'auto', marginBottom:16}}>
                  <table className="table" style={{fontSize:'0.82rem'}}>
                    <thead>
                      <tr>
                        <th>#</th>
                        <th>Source Phrase</th>
                        <th>Translated Phrase</th>
                        <th>Note</th>
                      </tr>
                    </thead>
                    <tbody>
                      {result.phrases.map(p => (
                        <tr key={p.index}>
                          <td>{p.index}</td>
                          <td style={{fontWeight:600}}>{p.sourcePhrase}</td>
                          <td style={{color:'var(--primary)', fontWeight:700}}>{p.translatedPhrase}</td>
                          <td style={{color:'var(--text-muted)'}}>{p.culturalNote}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}

              {result.suggestions?.length > 0 && (
                <div>
                  <div style={{fontWeight:600,marginBottom:6,fontSize:'0.88rem'}}>{t(lang, 'suggestions')}</div>
                  <ul style={{paddingLeft:18,fontSize:'0.85rem',lineHeight:1.7}}>
                    {result.suggestions.map((s, i) => (
                      <li key={i} style={{color:'var(--text-muted)',marginBottom:3}}>{s}</li>
                    ))}
                  </ul>
                </div>
              )}
            </div>
          )}
        </div>
      </div>

      {/* ─── SECTION 2: AI COVER GENERATOR (3 POTENTIAL COVERS FROM DESCRIPTION) ─── */}
      <div style={{marginBottom: 14, display:'flex', alignItems:'center', gap:10, flexWrap:'wrap'}}>
        <span className="badge" style={{background:'#fef3c7', color:'#92400e', fontSize:'0.85rem', padding:'5px 12px', fontWeight:700}}>Section 2</span>
        <h3 style={{margin:0, color:'var(--primary)', fontSize:'1.2rem'}}>AI Cover Studio — Generate 3 Potential Book Covers</h3>
      </div>

      <div className="card">
        <form onSubmit={generateCovers}>
          <div className="grid-3">
            <div className="form-group">
              <label className="form-label">Book Title (Optional)</label>
              <input
                className="form-input"
                value={coverTitle}
                onChange={e => setCoverTitle(e.target.value)}
                placeholder="e.g. የማለዳው ኮከብ / Morning Star"
              />
            </div>
            <div className="form-group">
              <label className="form-label">Genre</label>
              <select className="form-input form-select" value={coverGenre} onChange={e => setCoverGenre(e.target.value)}>
                <option value="Fiction">Fiction (ልብወለድ)</option>
                <option value="History">History (ታሪክ)</option>
                <option value="Romance">Romance (የፍቅር)</option>
                <option value="Philosophy">Philosophy (ፍልስፍና)</option>
                <option value="Science">Science &amp; Tech</option>
                <option value="Poetry">Poetry (ግጥም)</option>
                <option value="Religious">Religious &amp; Spiritual</option>
              </select>
            </div>
            <div className="form-group">
              <label className="form-label">Art Style</label>
              <select className="form-input form-select" value={coverStyle} onChange={e => setCoverStyle(e.target.value)}>
                <option value="auto">Auto (Follow Description)</option>
                <option value="photorealistic">Photorealistic / Cinematic</option>
                <option value="oil_painting">Oil Painting</option>
                <option value="watercolor">Watercolor</option>
                <option value="minimalist">Minimalist Graphic</option>
                <option value="digital_fantasy">Fantasy Illustration</option>
                <option value="vintage">Vintage / Heritage</option>
                <option value="line_art">Ink &amp; Sketch</option>
                <option value="anime">Anime / Stylized</option>
                <option value="3d_render">3D Sculpted Art</option>
              </select>
            </div>
          </div>

          <div className="form-group">
            <label className="form-label">
              Cover Specifications &amp; Description * (Describe exact subjects, colors, setting, lighting, style &amp; what to avoid)
            </label>
            <textarea
              className="form-input"
              rows={4}
              value={coverDesc}
              onChange={e => setCoverDesc(e.target.value)}
              placeholder="Example: A golden lion standing on a misty Ethiopian mountain cliff under a glowing red full moon, dramatic dark blue starry sky, oil painting style, no people..."
              required
              style={{resize:'vertical'}}
            />
          </div>

          <div style={{display:'flex', alignItems:'center', justifyContent:'space-between', flexWrap:'wrap', gap:12}}>
            <label style={{display:'flex', alignItems:'center', gap:8, fontSize:'0.88rem', cursor:'pointer', color:'var(--text)'}}>
              <input
                type="checkbox"
                checked={includeTitleOverlay}
                onChange={e => setIncludeTitleOverlay(e.target.checked)}
              />
              Overlay Book Title &amp; Genre onto generated cover image
            </label>
            <button className="btn btn-primary" disabled={coverLoading} style={{padding:'12px 24px'}}>
              {coverLoading ? '🎨 Designing 3 Covers...' : '🎨 Generate 3 Potential Book Covers'}
            </button>
          </div>
        </form>

        {coverError && <div className="alert alert-error" style={{marginTop:16}}>{coverError}</div>}

        {coverResult?.images && coverResult.images.length > 0 && (
          <div style={{marginTop:24}}>
            <div style={{fontWeight:700, fontSize:'1rem', color:'var(--primary)', marginBottom:6}}>
              ✨ Generated Cover Options Matching Your Specifications:
            </div>
            {coverResult.feedback && (
              <div style={{fontSize:'0.82rem', color:'var(--text-muted)', marginBottom:8}}>
                {coverResult.feedback}
              </div>
            )}
            {(coverResult.detected_mood || coverResult.detected_style || (coverResult.detected_motifs && coverResult.detected_motifs.length > 0)) && (
              <div style={{display:'flex', flexWrap:'wrap', gap:8, alignItems:'center', marginBottom:14}}>
                {coverResult.detected_mood && (
                  <span className="badge" style={{background:'#ecfdf5', color:'#065f46', fontWeight:700}}>
                    Mood: {coverResult.detected_mood}
                  </span>
                )}
                {coverResult.detected_style && (
                  <span className="badge" style={{background:'#eff6ff', color:'#1e40af', fontWeight:700}}>
                    Style: {coverResult.detected_style}
                  </span>
                )}
                {(coverResult.detected_motifs || []).map((kw, ki) => (
                  <span key={ki} className="badge" style={{background:'#fef3c7', color:'#92400e'}}>
                    #{kw}
                  </span>
                ))}
              </div>
            )}
            <div style={{display:'grid', gridTemplateColumns:'repeat(auto-fit, minmax(220px, 1fr))', gap:20}}>
              {coverResult.images.map((imgUrl, idx) => {
                const meta = coverResult.cover_concepts?.[idx]
                const isFallback = meta?.source === 'spec-raster' || meta?.source === 'vector-fallback'
                return (
                  <div key={idx} style={{border:'1px solid var(--border)', borderRadius:12, padding:12, background:'var(--surface)', boxShadow:'var(--shadow)', display:'flex', flexDirection:'column'}}>
                    <img
                      src={imgUrl}
                      alt={`Cover Concept ${idx + 1}`}
                      style={{width:'100%', height:'auto', display:'block', aspectRatio:'512/720', objectFit:'cover', borderRadius:8, marginBottom:10}}
                    />
                    <div style={{display:'flex', justifyContent:'space-between', alignItems:'flex-start', gap:6, marginBottom:4}}>
                      <div style={{fontWeight:700, fontSize:'0.88rem'}}>
                        {meta?.label || `Design Option ${idx + 1}`}
                      </div>
                      {meta?.source && (
                        <span className="badge" style={{
                          fontSize:'0.68rem',
                          padding:'2px 7px',
                          background: isFallback ? '#fef3c7' : '#dcfce7',
                          color: isFallback ? '#92400E' : '#166534',
                          whiteSpace:'nowrap',
                        }}>
                          {isFallback ? 'Scene Render' : 'AI Art'}
                        </span>
                      )}
                    </div>
                    {meta?.concept_summary && (
                      <div style={{fontSize:'0.78rem', color:'var(--text)', lineHeight:1.4, marginBottom:6}}>
                        {meta.concept_summary}
                      </div>
                    )}
                    {meta?.palette && (
                      <div style={{fontSize:'0.74rem', color:'var(--text-muted)', marginBottom:10}}>{meta.palette}</div>
                    )}
                    <div style={{marginTop:'auto', display:'flex', gap:8}}>
                      <button
                        type="button"
                        className="btn btn-outline btn-sm"
                        disabled={regenSlot !== null || coverLoading}
                        onClick={() => regenerateCoverSlot(idx)}
                        title="Generate a fresh variation for this cover slot"
                      >
                        {regenSlot === idx ? '⏳' : '🔄'}
                      </button>
                      <button
                        type="button"
                        className="btn btn-primary btn-sm"
                        style={{flex:1, justifyContent:'center'}}
                        onClick={() => navigate('/publish', {
                          state: {
                            title: coverTitle,
                            genre: coverGenre,
                            description: coverDesc,
                            cover_image_url: imgUrl,
                          }
                        })}
                      >
                        ✓ Use Cover &amp; Publish
                      </button>
                    </div>
                  </div>
                )
              })}
            </div>
          </div>
        )}
      </div>
    </div>
  )
}

// ─── Reusable Settings Panel (Change Password + Dark / White Theme for all dashboards) ─
function SettingsPanel() {
  const { user, changePassword } = useAuthCtx()
  const { theme, setTheme } = useTheme()
  const [currentPassword, setCurrentPassword] = useState('')
  const [newPassword, setNewPassword] = useState('')
  const [confirmPassword, setConfirmPassword] = useState('')
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')
  const [success, setSuccess] = useState('')

  const handlePasswordChange = async (e) => {
    e.preventDefault()
    setError('')
    setSuccess('')

    if (!currentPassword) {
      setError('Please enter your current password.')
      return
    }
    if (newPassword.length < 8 || !/[A-Z]/.test(newPassword) || !/[a-z]/.test(newPassword) || !/[0-9]/.test(newPassword)) {
      setError('New password must be at least 8 characters and include uppercase, lowercase, and a number.')
      return
    }
    if (newPassword !== confirmPassword) {
      setError('New password and confirm password do not match.')
      return
    }

    setSaving(true)
    try {
      const res = await changePassword(currentPassword, newPassword)
      setSuccess(res.message || 'Password updated successfully!')
      setCurrentPassword('')
      setNewPassword('')
      setConfirmPassword('')
    } catch (err) {
      setError(err.response?.data?.message || 'Failed to change password.')
    } finally {
      setSaving(false)
    }
  }

  return (
    <div className="settings-grid">
      {/* 1. Theme Section */}
      <div className="card">
        <h3 style={{ margin: '0 0 16px', color: 'var(--primary)', fontSize: '1.15rem' }}>
          🎨 Appearance
        </h3>

        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
          <button
            type="button"
            onClick={() => setTheme('light')}
            className={`ai-action-btn ${theme === 'light' ? 'selected' : ''}`}
            style={{ alignItems: 'center', textAlign: 'center', padding: 18 }}
          >
            <span style={{ fontSize: '1.8rem' }}>☀️</span>
            <strong style={{ fontSize: '0.95rem' }}>White Theme</strong>
            <span style={{ fontSize: '0.76rem', color: 'var(--text-muted)' }}>Clean bright paper look</span>
            {theme === 'light' && (
              <span className="badge badge-green" style={{ marginTop: 4 }}>✓ Active</span>
            )}
          </button>

          <button
            type="button"
            onClick={() => setTheme('dark')}
            className={`ai-action-btn ${theme === 'dark' ? 'selected' : ''}`}
            style={{ alignItems: 'center', textAlign: 'center', padding: 18 }}
          >
            <span style={{ fontSize: '1.8rem' }}>🌙</span>
            <strong style={{ fontSize: '0.95rem' }}>Dark Theme</strong>
            <span style={{ fontSize: '0.76rem', color: 'var(--text-muted)' }}>Low-glare night mode</span>
            {theme === 'dark' && (
              <span className="badge badge-green" style={{ marginTop: 4 }}>✓ Active</span>
            )}
          </button>
        </div>
      </div>

      {/* 2. Change Password Section */}
      <div className="card">
        <h3 style={{ margin: '0 0 16px', color: 'var(--primary)', fontSize: '1.15rem' }}>
          🔒 Change Password
        </h3>

        {error && <div className="alert alert-error">{error}</div>}
        {success && <div className="alert alert-success">✅ {success}</div>}

        <form onSubmit={handlePasswordChange}>
          <div className="form-group">
            <label className="form-label">Current Password *</label>
            <input
              type="password"
              className="form-input"
              value={currentPassword}
              onChange={e => setCurrentPassword(e.target.value)}
              placeholder="Enter current password"
              required
            />
          </div>

          <div className="form-group">
            <label className="form-label">New Password *</label>
            <input
              type="password"
              className="form-input"
              value={newPassword}
              onChange={e => setNewPassword(e.target.value)}
              placeholder="8+ chars, uppercase, lowercase & number"
              required
            />
          </div>

          <div className="form-group">
            <label className="form-label">Confirm New Password *</label>
            <input
              type="password"
              className="form-input"
              value={confirmPassword}
              onChange={e => setConfirmPassword(e.target.value)}
              placeholder="Re-enter new password"
              required
            />
          </div>

          <button type="submit" className="btn btn-primary" disabled={saving} style={{ width: '100%', justifyContent: 'center', padding: 12 }}>
            {saving ? 'Updating Password...' : '✓ Update Password'}
          </button>
        </form>
      </div>
    </div>
  )
}

function SettingsPage() {
  return (
    <div className="page container" style={{ maxWidth: 960 }}>
      <div className="section-title" style={{ marginBottom: 20 }}>⚙️ Settings</div>
      <SettingsPanel />
    </div>
  )
}

// ─── Mandatory Password Reset Modal After One-Time OTP Login ──────────────────
function ResetPasswordModal() {
  const { user, resetPassword, logout } = useAuthCtx()
  const [newPwd, setNewPwd] = useState('')
  const [confirmPwd, setConfirmPwd] = useState('')
  const [error, setError] = useState('')
  const [saving, setSaving] = useState(false)

  if (!user?.must_reset_password) return null

  const submitReset = async (e) => {
    e.preventDefault()
    setError('')
    if (newPwd.length < 8 || !/[A-Z]/.test(newPwd) || !/[a-z]/.test(newPwd) || !/[0-9]/.test(newPwd)) {
      setError('Password must be at least 8 characters and include uppercase, lowercase, and a number.')
      return
    }
    if (newPwd !== confirmPwd) {
      setError('Passwords do not match.')
      return
    }
    setSaving(true)
    try {
      await resetPassword(newPwd)
    } catch (err) {
      setError(err.response?.data?.message || 'Failed to update password.')
    } finally {
      setSaving(false)
    }
  }

  return (
    <div style={{
      position:'fixed', inset:0, zIndex:9999,
      background:'rgba(15, 23, 42, 0.72)',
      display:'flex', alignItems:'center', justifyContent:'center', padding:20,
      backdropFilter:'blur(4px)'
    }}>
      <div className="card" style={{width:'100%', maxWidth:440, padding:24, boxShadow:'0 20px 45px rgba(0,0,0,0.28)'}}>
        <h3 style={{margin:'0 0 6px', color:'var(--primary)'}}>🔐 Reset Your Password</h3>
        <p style={{fontSize:'0.86rem', color:'var(--text-muted)', marginBottom:16}}>
          <strong>{user.email}</strong>
        </p>
        {error && <div className="alert alert-error">{error}</div>}
        <form onSubmit={submitReset}>
          <div className="form-group">
            <label className="form-label">New Password *</label>
            <input
              type="password"
              className="form-input"
              value={newPwd}
              onChange={e => setNewPwd(e.target.value)}
              placeholder="8+ chars, upper, lower & number"
              required
            />
          </div>
          <div className="form-group">
            <label className="form-label">Confirm New Password *</label>
            <input
              type="password"
              className="form-input"
              value={confirmPwd}
              onChange={e => setConfirmPwd(e.target.value)}
              placeholder="Re-enter new password"
              required
            />
          </div>
          <div style={{display:'flex', gap:10, marginTop:14}}>
            <button type="submit" className="btn btn-primary" disabled={saving} style={{flex:1, justifyContent:'center'}}>
              {saving ? 'Saving...' : '✓ Save New Password'}
            </button>
            <button type="button" className="btn btn-outline" onClick={logout}>
              Logout
            </button>
          </div>
        </form>
      </div>
    </div>
  )
}

// ─── Help & Support Center Page ─────────────────────────────────────────────
function HelpPage() {
  const { lang } = useLang()
  const [query, setQuery] = useState('')
  const [category, setCategory] = useState('ALL')
  const [openIdx, setOpenIdx] = useState(0)

  const faqs = lang === 'am'
    ? [
        {
          cat: 'READERS',
          icon: '🪙',
          q: 'GETSE ቶከን ዋሌት እና የቻፓ (Chapa) ክፍያ እንዴት ይሰራል?',
          a: '1 የኢትዮጵያ ብር (ETB) = 1 GETSE ቶከን ነው። በዋሌትዎ ውስጥ Telebirr ወይም CBE Birr በመምረጥ በ Chapa Hosted Checkout በኩል ብር ገቢ ካደረጉ በኋላ "Verify" የሚለውን በመጫን ቶከኖችዎን ማግኘትና መጻሕፍትን በአንድ ንክኪ መግዛት ይችላሉ።',
        },
        {
          cat: 'READERS',
          icon: '📱',
          q: 'የገዛኋቸውን መጻሕፍት እንዴት ማንበብ እና ከመስመር ውጭ ማውረድ እችላለሁ?',
          a: 'መጽሐፍ ከገዙ በኋላ "My Library" ውስጥ ይታያል። በሞባይል መተግበሪያው ውስጥ "Download" የሚለውን በመንካት በስልክዎ ላይ ደህንነቱ በተጠበቀ መልኩ አውርደው ያለ ኢንተርኔት ማንበብ ይችላሉ።',
        },
        {
          cat: 'AUTHORS',
          icon: '✍️',
          q: 'መጽሐፍ ለማሳተም ምን ያስፈልጋል?',
          a: 'መጀመሪያ በ Profile ወይም Author Dashboard → Payment Accounts ውስጥ የ CBE ባንክ አካውንት ቁጥርዎን እና የ Telebirr ስልክ ቁጥርዎን ያስቀምጡ። ከዚያ PDF፣ የሽፋን ምስል እና የ EIPA የቅጂ መብት ሰነድ (ወይም የመንግሥት መጽሐፍ ከሆነ ተቋሙን) በማስገባት መጽሐፍዎን ያስገቡ።',
        },
        {
          cat: 'AUTHORS',
          icon: '💸',
          q: 'ደራሲዎች ከመጽሐፍ ሽያጭ ያገኙትን ገንዘብ እንዴት ያወጣሉ?',
          a: 'ከእያንዳንዱ ሽያጭ 93% ለደራሲው (7% የፕላትፎርም ክፍያ) ይሰላል። Author Dashboard → Withdrawals ትር ውስጥ በመሄድ Telebirr ወይም CBE መርጠው የማውጣት ጥያቄ (Request Withdrawal) ይላኩ። አስተዳዳሪው በ Chapa Payout ወይም በቀጥታ የባንክ/ቴሌብር ዝውውር ክፍያውን ያጸድቃል።',
        },
        {
          cat: 'SECURITY',
          icon: '🛡️',
          q: 'የ EIPA የቅጂ መብት ማረጋገጫ እና RAM DRM ጥበቃ ምንድን ነው?',
          a: 'የሚታተሙ መጻሕፍት በኦሪጅናሊቲ እና በኢትዮጵያ አዕምሯዊ ንብረት ባለስልጣን (EIPA) ሰነድ ይረጋገጣሉ። አንባቢዎች መጻሕፍትን በጊዜያዊ ማህደረ ትውስታ (Volatile RAM DRM) ውስጥ ብቻ ስለሚያነቡ የፋይል ዝርፊያን ይከላከላል።',
        },
        {
          cat: 'SECURITY',
          icon: '🚫',
          q: 'የቅጂ መብት ጥሰት ካየሁ እንዴት ሪፖርት አደርጋለሁ?',
          a: 'በሞባይል መተግበሪያው ውስጥ ከማንኛውም መጽሐፍ ዝርዝር ስር ያለውን "Report Copyright Issue" ቁልፍ በመጠቀም ወዲያውኑ ለአስተዳዳሪ ቡድናችን ሪፖርት ማድረግ ይችላሉ።',
        },
      ]
    : [
        {
          cat: 'READERS',
          icon: '🪙',
          q: 'How do GETSE Token Wallet & Chapa deposits work?',
          a: '1 ETB = 1 GETSE Token. Open your Wallet, choose Telebirr or CBE Birr, click Deposit via Chapa, complete checkout on the Chapa Hosted Checkout page, and click Verify Deposit. Your tokens are credited immediately after Chapa confirms payment.',
        },
        {
          cat: 'READERS',
          icon: '📱',
          q: 'How do I read and download purchased books?',
          a: 'Purchased books appear in My Library immediately. On the GETSE Android app, you can download books into encrypted offline storage and read anywhere without internet access.',
        },
        {
          cat: 'AUTHORS',
          icon: '✍️',
          q: 'How do I publish a book as an Author?',
          a: 'First save both your CBE Bank Account and Telebirr phone number in Profile or Author Dashboard → Payment Accounts. Then open Publish PDF Book, upload your PDF and cover (or generate covers/summaries with AI Assistant), and attach your EIPA copyright certificate (or mark as a Governmental/National book).',
        },
        {
          cat: 'AUTHORS',
          icon: '💸',
          q: 'How do Authors withdraw their 93% earnings?',
          a: 'For every paid sale, 93% is credited to your withdrawable author balance and 7% goes to the platform. Go to Author Dashboard → Withdrawals (or the Withdraw & Payouts tab on mobile), choose Telebirr or CBE, enter an amount, and submit Request Withdrawal. Admins approve payouts via Chapa Payout or direct transfer.',
        },
        {
          cat: 'SECURITY',
          icon: '🛡️',
          q: 'How do EIPA copyright verification and DRM work?',
          a: 'New submissions undergo automated originality screening plus Admin/EIPA verification before going live. Paid books cannot be downloaded as raw unencrypted PDFs and are protected with Volatile RAM DRM inside the reader.',
        },
        {
          cat: 'SECURITY',
          icon: '🚫',
          q: 'How can I report a copyright violation or pirated book?',
          a: 'On any book details page in the mobile app, tap "Report Copyright Issue" and submit the reason. Our moderation team reviews every report and takes down infringing titles.',
        },
      ]

  const filtered = faqs.filter(item => {
    const matchesCat = category === 'ALL' || item.cat === category
    const q = query.trim().toLowerCase()
    const matchesQ = !q || item.q.toLowerCase().includes(q) || item.a.toLowerCase().includes(q)
    return matchesCat && matchesQ
  })

  return (
    <div className="page container" style={{maxWidth: 920}}>
      <div
        className="card"
        style={{
          background: 'linear-gradient(135deg, #004d00 0%, #006400 55%, #16803c 100%)',
          color: 'white',
          padding: '28px 26px',
          marginBottom: 24,
        }}
      >
        <div style={{fontSize:'0.82rem', fontWeight:700, opacity:0.85, letterSpacing:0.6, marginBottom:6}}>
          GETSE DIGITAL LIBRARY
        </div>
        <h2 style={{margin:0, fontSize:'1.7rem'}}>❓ {t(lang, 'help_title')}</h2>
      </div>

      <div className="card" style={{marginBottom:20, padding:16}}>
        <div style={{display:'flex', gap:12, flexWrap:'wrap', alignItems:'center'}}>
          <input
            type="text"
            className="form-input"
            style={{flex:1, minWidth:220}}
            placeholder={t(lang, 'help_search_ph')}
            value={query}
            onChange={e => setQuery(e.target.value)}
          />
          <div style={{display:'flex', gap:6, flexWrap:'wrap'}}>
            {[
              { id:'ALL', label: t(lang, 'help_all') },
              { id:'READERS', label: t(lang, 'help_readers') },
              { id:'AUTHORS', label: t(lang, 'help_authors') },
              { id:'SECURITY', label: t(lang, 'help_security') },
            ].map(tab => (
              <button
                key={tab.id}
                type="button"
                className={`btn btn-sm ${category === tab.id ? 'btn-primary' : 'btn-outline'}`}
                onClick={() => { setCategory(tab.id); setOpenIdx(0) }}
              >
                {tab.label}
              </button>
            ))}
          </div>
        </div>
      </div>

      {filtered.length === 0 ? (
        <div className="card" style={{textAlign:'center', padding:36, color:'var(--text-muted)'}}>
          No matching help articles found.
        </div>
      ) : (
        <div style={{display:'flex', flexDirection:'column', gap:12, marginBottom:24}}>
          {filtered.map((item, idx) => {
            const isOpen = openIdx === idx
            return (
              <div
                key={item.q}
                className="card"
                style={{padding:0, overflow:'hidden', border: isOpen ? '1.5px solid var(--primary)' : '1px solid var(--border)'}}
              >
                <button
                  type="button"
                  onClick={() => setOpenIdx(isOpen ? -1 : idx)}
                  style={{
                    width:'100%',
                    textAlign:'left',
                    background:'transparent',
                    border:'none',
                    padding:'16px 20px',
                    cursor:'pointer',
                    display:'flex',
                    alignItems:'center',
                    justifyContent:'space-between',
                    gap:12,
                    color:'var(--text)',
                    fontWeight:700,
                    fontSize:'1rem',
                  }}
                >
                  <span style={{display:'flex', alignItems:'center', gap:10}}>
                    <span style={{fontSize:'1.25rem'}}>{item.icon}</span>
                    <span>{item.q}</span>
                  </span>
                  <span style={{color:'var(--primary)', fontWeight:900}}>{isOpen ? '−' : '+'}</span>
                </button>
                {isOpen && (
                  <div style={{padding:'0 20px 18px 50px', color:'var(--text-muted)', lineHeight:1.65, fontSize:'0.94rem'}}>
                    {item.a}
                  </div>
                )}
              </div>
            )
          })}
        </div>
      )}

      <div className="card" style={{display:'flex', justifyContent:'space-between', alignItems:'center', flexWrap:'wrap', gap:14, background:'rgba(0,100,0,0.04)'}}>
        <div>
          <strong style={{color:'var(--primary)', fontSize:'1.02rem'}}>📧 Need Direct Support?</strong>
          <div style={{color:'var(--text-muted)', fontSize:'0.88rem', marginTop:4}}>
            Contact the GETSE support &amp; EIPA compliance team at <code>getse136@gmail.com</code>
          </div>
        </div>
        <div style={{display:'flex', gap:8}}>
          <Link to="/catalog" className="btn btn-outline btn-sm">Browse Catalog</Link>
          <Link to="/mobile" className="btn btn-primary btn-sm">📱 Android App</Link>
        </div>
      </div>
    </div>
  )
}

// ─── App ──────────────────────────────────────────────────────────────────────
function AppContent() {
  const auth = useAuth()
  return (
    <AuthCtx.Provider value={auth}>
      <Router>
        <AppShell>
          <ResetPasswordModal />
          <Routes>
            <Route path="/" element={<RootRedirect />} />
            <Route path="/home" element={<HomePage />} />
            <Route path="/login" element={<LoginPage />} />
            <Route path="/admin/login" element={<AdminLoginPage />} />
            <Route path="/mobile" element={<MobileDownloadPage />} />
            <Route path="/download" element={<MobileDownloadPage />} />
            <Route path="/help" element={<HelpPage />} />
            <Route path="/catalog" element={<CatalogPage />} />
            <Route path="/library" element={<PrivateRoute><LibraryPage /></PrivateRoute>} />
            <Route path="/translator" element={<PrivateRoute><TranslatorPage /></PrivateRoute>} />
            <Route path="/settings" element={<PrivateRoute><SettingsPage /></PrivateRoute>} />
            <Route path="/publish" element={<PrivateRoute allowedRoles={['AUTHOR', 'ADMIN']}><PublishPage /></PrivateRoute>} />
            <Route path="/profile" element={<PrivateRoute allowedRoles={['AUTHOR', 'ADMIN']}><AuthorProfilePage /></PrivateRoute>} />
            <Route path="/revenue" element={<PrivateRoute allowedRoles={['AUTHOR', 'ADMIN']}><RevenuePage /></PrivateRoute>} />
            <Route path="/ai-assistant" element={<PrivateRoute allowedRoles={['AUTHOR', 'ADMIN']}><AIAssistantPage /></PrivateRoute>} />
            <Route path="/admin" element={<PrivateRoute allowedRoles={['ADMIN']}><AdminPage /></PrivateRoute>} />
            <Route path="*" element={<Navigate to="/" />} />
          </Routes>
        </AppShell>
      </Router>
    </AuthCtx.Provider>
  )
}

function App() {
  const [lang, setLang] = useState('en')
  const toggleLang = () => setLang(l => l === 'en' ? 'am' : 'en')

  const [theme, setThemeState] = useState(() => localStorage.getItem('getse_theme') || 'light')
  const setTheme = (next) => {
    const val = next === 'dark' ? 'dark' : 'light'
    setThemeState(val)
    localStorage.setItem('getse_theme', val)
  }
  const toggleTheme = () => setTheme(theme === 'dark' ? 'light' : 'dark')

  useEffect(() => {
    document.documentElement.setAttribute('data-theme', theme)
  }, [theme])
  
  return (
    <ThemeCtx.Provider value={{ theme, setTheme, toggleTheme }}>
      <LangCtx.Provider value={{ lang, toggleLang }}>
        <AppContent />
      </LangCtx.Provider>
    </ThemeCtx.Provider>
  )
}

export default App
