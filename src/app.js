import dotenv from 'dotenv';
import express from 'express';
import cors from 'cors';
import compression from 'compression';
import errorHandler from './middleware/errorHandler.middleware.js';
import adminRoutes from './routes/admin.routes.js';
import authRoutes from './routes/auth.routes.js';
import productRoutes from './routes/product.routes.js';
import categoryRoutes from './routes/category.routes.js';
import orderRoutes from './routes/order.routes.js';
import paymentRoutes from './routes/payment.routes.js';
import reviewRoutes from './routes/review.routes.js';
import notificationRoutes from './routes/notification.routes.js';
import commentRoutes from './routes/comment.routes.js';
import userRoutes from './routes/user.routes.js';
import dashboardRoutes from './routes/dashboard.routes.js';
import settingsRoutes from './routes/settings.routes.js';
import cartRoutes from './routes/cart.routes.js';
import profileRoutes from './routes/profile.routes.js';
import wishlistRoutes from './routes/wishlist.routes.js';
import profitRoutes from './routes/profit.routes.js';
import contactRoutes from './routes/contact.routes.js';
import deliveryRoutes from './routes/delivery.routes.js';
import offlineOrderRoutes from './routes/offlineOrder.routes.js';
import couponRoutes from './routes/coupon.routes.js';
import tutorRoutes from './routes/tutor.routes.js';
import sessionRoutes from './routes/session.routes.js';
import workshopRoutes from './routes/workshop.routes.js';
import internshipRoutes from './routes/internship.routes.js';
import galleryRoutes from './routes/gallery.routes.js';
import projectRoutes from './routes/project.routes.js';
import visitorRoutes from './routes/visitor.routes.js';
import feedbackRoutes from './routes/feedback.routes.js';
import projectBookingRoutes from './routes/projectBooking.routes.js';
import privacyRoutes from './routes/privacy.routes.js';

import developedProductRoutes from './routes/developedProduct.routes.js';
import productDevContentRoutes from './routes/productDevContent.routes.js';
import { addRealtimeClient, publishDataChange } from './utils/realtime.js';


dotenv.config();

const app = express();

// Middleware
app.use(compression());
app.use(express.json());

// Security Headers
app.use((req, res, next) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('X-Frame-Options', 'DENY');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  res.setHeader('Strict-Transport-Security', 'max-age=31536000; includeSubDomains; preload');
  res.setHeader('Content-Security-Policy', "default-src 'self' https: data: 'unsafe-inline' 'unsafe-eval'; img-src 'self' https: data: blob:; font-src 'self' https: data:;");
  next();
});
app.get('/api/health', (_req, res) => {
  res.status(200).json({ status: 'ok' });
});
app.get('/api/realtime', (req, res) => {
  res.set({
    'Cache-Control': 'no-cache',
    Connection: 'keep-alive',
    'Content-Type': 'text/event-stream',
  });
  res.flushHeaders();
  res.write(': connected\n\n');
  const heartbeat = setInterval(() => res.write(': heartbeat\n\n'), 25000);
  req.on('close', () => {
    clearInterval(heartbeat);
  });
});
// Support multiple origins via comma-separated CORS_ORIGIN env variable
const configuredCors = process.env.CORS_ORIGIN?.trim();
const defaultCors = "http://localhost:5173,https://inovative-hub.com,https://www.inovative-hub.com,https://innovative-hub.com,https://www.innovative-hub.com";
const rawCors = configuredCors ? `${defaultCors},${configuredCors}` : defaultCors;
const allowedOrigins = rawCors === '*'
  ? ['*']
  : rawCors.split(',').map((s) => s.trim()).filter(Boolean);

const isAllowedOrigin = (origin) => {
  if (!origin) return true;
  if (allowedOrigins.includes('*')) return true;
  if (allowedOrigins.includes(origin)) return true;
  if (/^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(origin)) return true;
  if (/^http:\/\/192\.168\.\d+\.\d+(:\d+)?$/.test(origin)) return true;
  if (/^http:\/\/10\.\d+\.\d+\.\d+(:\d+)?$/.test(origin)) return true;
  if (/^http:\/\/172\.(1[6-9]|2\d|3[0-1])\.\d+\.\d+(:\d+)?$/.test(origin)) return true;
  if (origin.endsWith('.inovative-hub.com') || origin.endsWith('.innovative-hub.com')) return true;
  if (origin.endsWith('.vercel.app') || origin.endsWith('.netlify.app')) return true;
  return false;
};

app.use(
  cors({
    origin: (origin, callback) => {
      if (isAllowedOrigin(origin)) return callback(null, true);
      return callback(new Error('Not allowed by CORS'));
    },
    credentials: true,
  })
);

// Keep all open admin and customer views in sync after a successful mutation.
// The event has only route/method metadata, so protected data remains protected.
app.use((req, res, next) => {
  // Uploading a file only returns a Cloudinary URL. It is not a data update,
  // and broadcasting it would remount an open form before the user can submit.
  if (!['POST', 'PUT', 'PATCH', 'DELETE'].includes(req.method) || req.path.includes('/upload/')) return next();
  res.once('finish', () => {
    if (res.statusCode >= 200 && res.statusCode < 400) {
      publishDataChange({ method: req.method, path: req.path });
    }
  });
  next();
});

app.get('/api/realtime', (req, res) => {
  res.status(200);
  res.set({
    'Content-Type': 'text/event-stream',
    'Cache-Control': 'no-cache, no-transform',
    Connection: 'keep-alive',
    'X-Accel-Buffering': 'no',
  });
  res.flushHeaders();
  res.write('retry: 3000\n\n');
  const removeClient = addRealtimeClient(res);
  const heartbeat = setInterval(() => res.write(': ping\n\n'), 25000);
  req.on('close', () => {
    clearInterval(heartbeat);
    removeClient();
  });
});

// Routes
app.use("/api/user", profileRoutes);
app.use("/api/wishlist", wishlistRoutes);
app.use("/api/admin", adminRoutes);
app.use("/api/auth", authRoutes);
app.use("/api/products", productRoutes);
app.use("/api/categories", categoryRoutes);
app.use("/api/orders", orderRoutes);
app.use("/api/cart", cartRoutes);
app.use("/api/payments", paymentRoutes);
app.use("/api/reviews", reviewRoutes);
app.use("/api/comments", commentRoutes);
app.use("/api/notifications", notificationRoutes);
app.use("/api/users", userRoutes);
app.use("/api/dashboard", dashboardRoutes);
app.use("/api/settings", settingsRoutes);
app.use("/api/profit", profitRoutes);
app.use("/api/contact", contactRoutes);
app.use("/api/delivery", deliveryRoutes);
app.use("/api/offline-orders", offlineOrderRoutes);
app.use("/api/coupons", couponRoutes);
app.use("/api/tutors", tutorRoutes);
app.use("/api/sessions", sessionRoutes);
app.use("/api/workshops", workshopRoutes);
app.use("/api/internships", internshipRoutes);
app.use("/api/gallery", galleryRoutes);
app.use("/api/projects", projectRoutes);
app.use("/api/developed-products", developedProductRoutes);
app.use("/api/product-dev-content", productDevContentRoutes);
app.use("/api/visitors", visitorRoutes);
app.use("/api/feedback", feedbackRoutes);
app.use("/api/project-bookings", projectBookingRoutes);
app.use("/api/privacy", privacyRoutes);


app.use(errorHandler);

export default app;


