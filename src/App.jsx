import './App.css'
import ProtectedRoute from './components/ProtectedRoute';
import { BrowserRouter, Route, Routes } from 'react-router-dom'
import HomePage from './pages/homePage';
import LoginPage from './pages/loginPage';
import SignupPage from './pages/signupPage';
import ForgotPasswordPage from './pages/forgotPasswordPage';
import ResetPasswordPage from './pages/resetPasswordPage';
import AboutPage from './pages/aboutPage';
import ContactPage from './pages/contactPage';
import ProductDetailsPage from './pages/productDetailsPage';
import CartPage from './pages/cartPage';
import ShopPage from './pages/shopPage';
import CategoriesPage from './pages/categoriesPage';
import ArtisansPage from './pages/artisansPage';
import ArtisanDetailsPage from './pages/artisanDetailsPage';
import CheckoutPage from './pages/checkoutPage';
import OrderSuccessPage from './pages/orderSuccessPage';
import MyOrdersPage from './pages/myOrdersPage';
import OrderDetailsPage from './pages/orderDetailsPage';
import WishlistPage from './pages/wishlistPage';
import SellerProfilePage from './pages/sellerProfilePage';
import SellerDashboardPage from './pages/sellerDashboardPage';
import SellerProductsPage from './pages/sellerProductsPage';
import SellerOrdersPage from './pages/sellerOrdersPage';
import AdminDashboardPage from './pages/adminDashboardPage';
import AdminSellersPage from './pages/adminSellersPage';
import AdminProductsPage from './pages/adminProductsPage';
import AdminOrdersPage from './pages/adminOrdersPage';
import AdminUsersPage from './pages/adminUsersPage';
import { OrderNotificationsProvider } from './context/OrderNotificationsContext';

function App() {
  return (
    <>
      <BrowserRouter>
        <OrderNotificationsProvider>
        <Routes>

          <Route path='/' element={<HomePage />} />
          <Route path='/login' element={<LoginPage />} />
          <Route path="/signup" element={<SignupPage />} />
          <Route path='/forgotPassword' element={<ForgotPasswordPage />} />
          <Route path='/reset-password/:token' element={<ResetPasswordPage />} />
          <Route path='/about' element={<AboutPage />} />
          <Route path='/contact' element={<ContactPage />} />
          <Route path="/products/:id" element={<ProductDetailsPage />} />
          <Route path='/cart' element={<CartPage />} />
          <Route path='/checkout' element={<ProtectedRoute><CheckoutPage /></ProtectedRoute>} />
          <Route path='/order-success' element={<ProtectedRoute><OrderSuccessPage /></ProtectedRoute>} />
          <Route path='/orders' element={<ProtectedRoute><MyOrdersPage /></ProtectedRoute>} />
          <Route path='/orders/:id' element={<ProtectedRoute><OrderDetailsPage /></ProtectedRoute>} />
          <Route path='/wishlist' element={<WishlistPage />} />
          <Route path='/seller' element={<ProtectedRoute><SellerProfilePage /></ProtectedRoute>} />
          <Route path='/seller/dashboard' element={<ProtectedRoute><SellerDashboardPage /></ProtectedRoute>} />
          <Route path='/seller/products' element={<ProtectedRoute><SellerProductsPage /></ProtectedRoute>} />
          <Route path='/seller/orders' element={<ProtectedRoute><SellerOrdersPage /></ProtectedRoute>} />
          <Route path='/admin' element={<ProtectedRoute roles={['admin']}><AdminDashboardPage /></ProtectedRoute>} />
          <Route path='/admin/sellers' element={<ProtectedRoute roles={['admin']}><AdminSellersPage /></ProtectedRoute>} />
          <Route path='/admin/products' element={<ProtectedRoute roles={['admin']}><AdminProductsPage /></ProtectedRoute>} />
          <Route path='/admin/orders' element={<ProtectedRoute roles={['admin']}><AdminOrdersPage /></ProtectedRoute>} />
          <Route path='/admin/users' element={<ProtectedRoute roles={['admin']}><AdminUsersPage /></ProtectedRoute>} />
          <Route path='/shop' element={<ShopPage />} />
          <Route path='/categories' element={<CategoriesPage />} />
          <Route path='/artisans' element={<ArtisansPage />} />
          <Route path='/artisans/:slug' element={<ArtisanDetailsPage />} />
          <Route path='/artisan/:slug' element={<ArtisanDetailsPage />} />

        </Routes>
        </OrderNotificationsProvider>

      </BrowserRouter>

    </>
  )
}

export default App
