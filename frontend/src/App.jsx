import { BrowserRouter as Router, Routes, Route, useLocation } from 'react-router-dom';
import Header from './components/Header';
import Footer from './components/Footer';
import WhatsAppButton from './components/WhatsAppButton';
import ChatButton from './components/ChatButton';
import BackButton from './components/BackButton';
import Home from './pages/Home';
import Login from './pages/Login';
import Register from './pages/Register';
import ForgotPassword from './pages/ForgotPassword';
import ResetPassword from './pages/ResetPassword';
import Shop from './pages/Shop';
import ProductDetail from './pages/ProductDetail';
import Cart from './pages/Cart';
import Checkout from './pages/Checkout';
import Profile from './pages/Profile';
import MyOrders from './pages/MyOrders';
import Wishlist from './pages/Wishlist';
import Addresses from './pages/Addresses';
import UserSettings from './pages/UserSettings';
import BlogList from './pages/BlogList';
import BlogDetail from './pages/BlogDetail';
import { AuthProvider } from './context/AuthContext';
import { CartProvider } from './context/CartContext';
import { ToastProvider } from './context/ToastContext';
import { SettingsProvider } from './context/SettingsContext';
import { SocketProvider } from './context/SocketContext';
import ErrorBoundary from './components/ErrorBoundary';

// Marketplace Pages
import VendorRegister from './pages/VendorRegister';
import PlanCheckout from './pages/PlanCheckout';
import VendorShop from './pages/VendorShop';
import VendorsList from './pages/VendorsList';
import Messages from './pages/Messages';
import Pricing from './pages/Pricing';
import ForwardersList from './pages/ForwardersList';
import ForwarderDetail from './pages/ForwarderDetail';
import ForwarderRegister from './pages/ForwarderRegister';
import ForwarderDashboard from './pages/forwarder/ForwarderDashboard';
import ShipmentDetail from './pages/ShipmentDetail';
import MyShipments from './pages/MyShipments';
import VirtualCards from './pages/VirtualCards';

// Vendor Dashboard Pages
import VendorLayout from './pages/vendor/VendorLayout';
import VendorDashboard from './pages/vendor/VendorDashboard';
import VendorProducts from './pages/vendor/VendorProducts';
import VendorOrders from './pages/vendor/VendorOrders';
import VendorSubscription from './pages/vendor/VendorSubscription';
import VendorSettings from './pages/vendor/VendorSettings';
import VendorProductForm from './pages/vendor/VendorProductForm';
import VendorWallet from './pages/vendor/VendorWallet';
import VendorCoupons from './pages/vendor/VendorCoupons';
import VendorCategories from './pages/vendor/VendorCategories';
import VendorLocalCodPage from './pages/vendor/VendorLocalCodPage';

// Delivery Agent Dashboard & Registration
import DeliveryDashboard from './pages/delivery/DeliveryDashboard';
import DeliveryRegister from './pages/DeliveryRegister';
import StaticPageView from './pages/StaticPageView';

// Admin Pages
import AdminLayout from './pages/admin/AdminLayout';
import AdminLogin from './pages/admin/AdminLogin';
import Dashboard from './pages/admin/Dashboard';
import Products from './pages/admin/Products';
import ProductForm from './pages/admin/ProductForm';
import Categories from './pages/admin/Categories';
import Orders from './pages/admin/Orders';
import LocalCodAdmin from './pages/admin/LocalCodAdmin';
import Users from './pages/admin/Users';
import Banners from './pages/admin/Banners';
import Blogs from './pages/admin/Blogs';
import Reviews from './pages/admin/Reviews';
import Settings from './pages/admin/Settings';
import Vendors from './pages/admin/Vendors';
import Forwarders from './pages/admin/Forwarders';
import Subscriptions from './pages/admin/Subscriptions';
import ChatModeration from './pages/admin/ChatModeration';
import Partners from './pages/admin/Partners';
import AdminWallet from './pages/admin/AdminWallet';
import Disputes from './pages/admin/Disputes';
import StaticPages from './pages/admin/StaticPages';
import AdminVirtualCards from './pages/admin/AdminVirtualCards';

// Layout pour les pages publiques
const PublicLayout = ({ children }) => {
  const location = useLocation();
  const showBack = location.pathname !== '/';
  return (
    <div className="min-h-screen flex flex-col bg-gray-100">
      <Header />
      <main className="flex-grow">
        {showBack && (
          <div className="max-w-7xl mx-auto px-4 pt-3">
            <BackButton />
          </div>
        )}
        {children}
      </main>
      <Footer />
      <ChatButton />
      <WhatsAppButton />
    </div>
  );
};

const isCustomVendorDomain = () => {
  if (typeof window === 'undefined') return false;
  const host = window.location.hostname.toLowerCase();
  if (!host || host === 'localhost' || host === '127.0.0.1' || host.startsWith('192.168.')) return false;
  if (host.endsWith('.vercel.app') || host.endsWith('.onrender.com')) return false;
  return true;
};

function App() {
  const customDomainHost = isCustomVendorDomain() ? window.location.hostname.toLowerCase() : '';
  return (
    <ErrorBoundary>
      <SettingsProvider>
        <AuthProvider>
          <SocketProvider>
            <CartProvider>
              <ToastProvider>
                <Router>
                  <Routes>
                    {/* Routes publiques */}
                    <Route path="/" element={<PublicLayout>{customDomainHost ? <VendorShop customDomainHost={customDomainHost} /> : <Home />}</PublicLayout>} />
                    <Route path="/login" element={<PublicLayout><Login /></PublicLayout>} />
                    <Route path="/register" element={<PublicLayout><Register /></PublicLayout>} />
                    <Route path="/forgot-password" element={<PublicLayout><ForgotPassword /></PublicLayout>} />
                    <Route path="/reset-password/:token" element={<PublicLayout><ResetPassword /></PublicLayout>} />
                    <Route path="/shop" element={<PublicLayout><Shop /></PublicLayout>} />
                    <Route path="/product/:id" element={<PublicLayout><ProductDetail /></PublicLayout>} />
                    <Route path="/cart" element={<PublicLayout><Cart /></PublicLayout>} />
                    <Route path="/checkout" element={<PublicLayout><Checkout /></PublicLayout>} />
                    <Route path="/profile" element={<PublicLayout><Profile /></PublicLayout>} />
                    <Route path="/orders" element={<PublicLayout><MyOrders /></PublicLayout>} />
                    <Route path="/wishlist" element={<PublicLayout><Wishlist /></PublicLayout>} />
                    <Route path="/addresses" element={<PublicLayout><Addresses /></PublicLayout>} />
                    <Route path="/settings" element={<PublicLayout><UserSettings /></PublicLayout>} />
                    <Route path="/blog" element={<PublicLayout><BlogList /></PublicLayout>} />
                    <Route path="/blog/:slug" element={<PublicLayout><BlogDetail /></PublicLayout>} />

                    {/* Marketplace Routes */}
                    <Route path="/pricing" element={<PublicLayout><Pricing /></PublicLayout>} />
                    <Route path="/vendor/plan-checkout" element={<PublicLayout><PlanCheckout /></PublicLayout>} />
                    <Route path="/vendor/register" element={<PublicLayout><VendorRegister /></PublicLayout>} />
                    <Route path="/vendors" element={<PublicLayout><VendorsList /></PublicLayout>} />
                    <Route path="/shop/:slug" element={<PublicLayout><VendorShop /></PublicLayout>} />
                    <Route path="/boutique/:slug" element={<PublicLayout><VendorShop /></PublicLayout>} />
                    <Route path="/messages" element={<PublicLayout><Messages /></PublicLayout>} />
                    
                    {/* Transit & Fret International (Section 16) */}
                    <Route path="/forwarders" element={<PublicLayout><ForwardersList /></PublicLayout>} />
                    <Route path="/forwarders/:id" element={<PublicLayout><ForwarderDetail /></PublicLayout>} />
                    <Route path="/forwarder/register" element={<PublicLayout><ForwarderRegister /></PublicLayout>} />
                    <Route path="/forwarder/dashboard" element={<PublicLayout><ForwarderDashboard /></PublicLayout>} />
                    <Route path="/shipments/:id" element={<PublicLayout><ShipmentDetail /></PublicLayout>} />
                    <Route path="/my-shipments" element={<PublicLayout><MyShipments /></PublicLayout>} />
                    <Route path="/virtual-cards" element={<PublicLayout><VirtualCards /></PublicLayout>} />

                    {/* Pages Statiques */}
                    <Route path="/about" element={<PublicLayout><StaticPageView fixedSlug="about" /></PublicLayout>} />
                    <Route path="/contact" element={<PublicLayout><StaticPageView fixedSlug="contact" /></PublicLayout>} />
                    <Route path="/faq" element={<PublicLayout><StaticPageView fixedSlug="faq" /></PublicLayout>} />
                    <Route path="/terms" element={<PublicLayout><StaticPageView fixedSlug="terms" /></PublicLayout>} />
                    <Route path="/privacy" element={<PublicLayout><StaticPageView fixedSlug="privacy" /></PublicLayout>} />
                    <Route path="/page/:slug" element={<PublicLayout><StaticPageView /></PublicLayout>} />

                    {/* Delivery Agent Registration & Dashboard */}
                    <Route path="/delivery/register" element={<PublicLayout><DeliveryRegister /></PublicLayout>} />
                    <Route path="/delivery/dashboard" element={<PublicLayout><DeliveryDashboard /></PublicLayout>} />

                    {/* Vendor Dashboard Routes */}
                    <Route path="/vendor/dashboard" element={<VendorLayout />}>
                      <Route index element={<VendorDashboard />} />
                      <Route path="products" element={<VendorProducts />} />
                      <Route path="products/new" element={<VendorProductForm />} />
                      <Route path="products/:id/edit" element={<VendorProductForm />} />
                      <Route path="orders" element={<VendorOrders />} />
                      <Route path="local-cod" element={<VendorLocalCodPage />} />
                      <Route path="categories" element={<VendorCategories />} />
                      <Route path="wallet" element={<VendorWallet />} />
                      <Route path="coupons" element={<VendorCoupons />} />
                      <Route path="messages" element={<Messages />} />
                      <Route path="subscription" element={<VendorSubscription />} />
                      <Route path="settings" element={<VendorSettings />} />
                    </Route>

                    {/* Route Admin Login (sans layout admin) */}
                    <Route path="/admin/login" element={<AdminLogin />} />

                    {/* Routes Admin (avec layout admin) */}
                    <Route path="/admin" element={<AdminLayout />}>
                      <Route index element={<Dashboard />} />
                      <Route path="wallet" element={<AdminWallet />} />
                      <Route path="virtual-cards" element={<AdminVirtualCards />} />
                      <Route path="vendors" element={<Vendors />} />
                      <Route path="forwarders" element={<Forwarders />} />
                      <Route path="subscriptions" element={<Subscriptions />} />
                      <Route path="products" element={<Products />} />
                      <Route path="products/new" element={<ProductForm />} />
                      <Route path="products/:id/edit" element={<ProductForm />} />
                      <Route path="categories" element={<Categories />} />
                      <Route path="orders" element={<Orders />} />
                      <Route path="local-cod" element={<LocalCodAdmin />} />
                      <Route path="drivers" element={<LocalCodAdmin />} />
                      <Route path="disputes" element={<Disputes />} />
                      <Route path="users" element={<Users />} />
                      <Route path="chat" element={<ChatModeration />} />
                      <Route path="partners" element={<Partners />} />
                      <Route path="banners" element={<Banners />} />
                      <Route path="blogs" element={<Blogs />} />
                      <Route path="pages" element={<StaticPages />} />
                      <Route path="reviews" element={<Reviews />} />
                      <Route path="settings" element={<Settings />} />
                    </Route>
                  </Routes>
                </Router>
              </ToastProvider>
            </CartProvider>
          </SocketProvider>
        </AuthProvider>
      </SettingsProvider>
    </ErrorBoundary>
  );
}

export default App;
