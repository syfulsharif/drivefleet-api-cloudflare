# DriveFleet Backend API

Node.js + Express + MongoDB API server for the DriveFleet luxury car rental platform.

## Features

- **Express.js** REST API server
- **MongoDB** with Mongoose ODM
- **JWT** authentication with HTTP-only cookies
- **Password hashing** with bcrypt
- **CORS** support for frontend integration
- **Environment configuration** with dotenv
- **Production-optimized** with esbuild

## Project Structure

```
src/
├── server.ts              # Main server file
├── models/               # Mongoose schemas
│   ├── User.ts
│   ├── Car.ts
│   └── Booking.ts
├── controllers/          # Route handlers
│   ├── authController.ts
│   ├── carController.ts
│   └── bookingController.ts
├── routes/              # Express routes
│   ├── authRoutes.ts
│   ├── carRoutes.ts
│   └── bookingRoutes.ts
└── middleware/          # Custom middleware
    └── auth.ts          # JWT protection
```

## Development

### Prerequisites
- Node.js 18+
- npm or yarn
- MongoDB Atlas account (or local MongoDB)

### Setup

```bash
cd drivefleet_backend_cpanel
npm install
```

### Environment Configuration

Create `.env` file (copy from `.env.example`):

```bash
cp .env.example .env
```

Edit `.env`:
```
MONGODB_URI=mongodb+srv://username:password@cluster.mongodb.net/drivefleet
JWT_SECRET=your-secret-key-change-this
PORT=3000
NODE_ENV=development
CORS_ORIGIN=http://localhost:5173
```

### Development Server

```bash
npm run dev
```

Server runs at `http://localhost:3000`

### Production Build

```bash
npm run build
npm start
```

## Cloudflare Worker Deployment

This project includes a Cloudflare Worker entrypoint at `src/worker.ts` and a Wrangler config file `wrangler.toml`.

### Prerequisites

1. **Cloudflare Account** - Sign up at [dash.cloudflare.com](https://dash.cloudflare.com)
2. **Wrangler CLI** - Install with: `npm install -g wrangler`
3. **Node.js 18+**

### Setup

```bash
npm install
```

### Generate TypeScript Types

Generate type definitions for your Worker environment:

```bash
npm run cf-typegen
```

This creates a `worker-configuration.d.ts` file for type safety.

### Configure Secrets

Set sensitive environment variables using Wrangler secrets:

```bash
# Required secrets
wrangler secret put JWT_SECRET
# Enter a strong random string when prompted

wrangler secret put MONGODB_DATA_API_KEY
# Enter your MongoDB Data API key when prompted
```

### Configure Non-Secret Variables

Edit `wrangler.toml` to add non-sensitive configuration:

```toml
[vars]
MONGODB_DATA_API_URL = "https://data.mongodb-api.com/app/YOUR_APP_ID/endpoint/data/v1"
MONGODB_DATA_API_DB = "drivefleet"
MONGODB_DATA_API_DATASOURCE = "Cluster0"
CORS_ORIGIN = "https://your-frontend-domain.com"
NODE_ENV = "production"
```

### MongoDB Data API Setup

1. Go to [MongoDB Atlas](https://www.mongodb.com/atlas/database)
2. Create a Data API key in your cluster
3. Enable the Data API in your cluster settings
4. Add the endpoint URL, database name, and datasource to `wrangler.toml`
5. Add the API key via `wrangler secret put MONGODB_DATA_API_KEY`

### Local Development

Start the Cloudflare Workers development server:

```bash
npm run wrangler:dev
```

Your API will be available at `http://localhost:8787`. The health endpoint is at `/api/health`.

### Test Endpoints Locally

```bash
# Health check
curl http://localhost:8787/api/health

# Register user
curl -X POST http://localhost:8787/api/auth/register \
  -H "Content-Type: application/json" \
  -d '{"name": "Test User", "email": "test@example.com", "password": "Password123"}'

# Login
curl -X POST http://localhost:8787/api/auth/login \
  -H "Content-Type: application/json" \
  -d '{"email": "test@example.com", "password": "Password123"}'
```

### Deploy to Cloudflare

Publish your Worker to the Cloudflare network:

```bash
npm run wrangler:publish
# or
npm run wrangler:deploy
```

After successful deployment, you'll receive a URL like:
```
https://drivefleet-backend.<your-subdomain>.workers.dev
```

### Verify Production Deployment

```bash
curl https://drivefleet-backend.<your-subdomain>.workers.dev/api/health
```

### Troubleshooting Deployment

1. **Secrets not set**: Ensure all `wrangler secret put` commands were run
2. **MongoDB connection**: Verify Data API URL, key, database, and datasource are correct
3. **CORS errors**: Ensure `CORS_ORIGIN` matches your frontend URL exactly

### Update Running Worker

To update environment variables:
```bash
wrangler secret put JWT_SECRET
```

To redeploy after code changes:
```bash
npm run wrangler:publish
```

## API Endpoints

### Authentication

```
POST   /api/auth/register    - Register new user
POST   /api/auth/login       - Login user
POST   /api/auth/logout      - Logout user
GET    /api/auth/me          - Get current user (protected)
```

### Cars

```
GET    /api/cars             - Get all cars (search supported)
GET    /api/cars/:id         - Get car by ID
POST   /api/cars             - Create car (protected)
PUT    /api/cars/:id         - Update car (protected)
DELETE /api/cars/:id         - Delete car (protected)
```

### Bookings

```
POST   /api/bookings         - Create booking (protected)
GET    /api/bookings/mine    - Get user's bookings (protected)
```

### Health Check

```
GET    /api/health           - Server health status
```

## Database Models

### User
```typescript
{
  name: String (required),
  email: String (required, unique),
  password: String (hashed, required),
  role: String (enum: 'user', 'admin', default: 'user'),
  timestamps: true
}
```

**Password Requirements:**
- At least 6 characters
- At least one uppercase letter
- At least one lowercase letter

### Car
```typescript
{
  title: String (required),
  brand: String (required),
  description: String (required),
  pricePerDay: Number (required),
  image: String (URL, required),
  isAvailable: Boolean (default: true),
  addedBy: ObjectId (User, required),
  bookingCount: Number (default: 0),
  timestamps: true
}
```

### Booking
```typescript
{
  user: ObjectId (User, required),
  car: ObjectId (Car, required),
  startDate: Date (required),
  endDate: Date (required),
  totalPrice: Number (required),
  status: String (enum: 'pending', 'confirmed', 'cancelled', 'completed'),
  timestamps: true
}
```

## Authentication

Uses JWT tokens stored in HTTP-only cookies:

```javascript
// Cookie options
{
  httpOnly: true,        // Not accessible via JavaScript
  secure: true,          // HTTPS only in production
  sameSite: 'none',      // Allow cross-site in production
  maxAge: 30 * 24 * 60 * 60 * 1000  // 30 days
}
```

## Request Examples

### Register User
```bash
curl -X POST http://localhost:3000/api/auth/register \
  -H "Content-Type: application/json" \
  -d '{
    "name": "John Doe",
    "email": "john@example.com",
    "password": "SecurePass123"
  }'
```

### Login
```bash
curl -X POST http://localhost:3000/api/auth/login \
  -H "Content-Type: application/json" \
  -d '{
    "email": "john@example.com",
    "password": "SecurePass123"
  }' \
  -c cookies.txt
```

### Get Current User (Protected)
```bash
curl http://localhost:3000/api/auth/me \
  -b cookies.txt
```

### Create Car (Protected)
```bash
curl -X POST http://localhost:3000/api/cars \
  -H "Content-Type: application/json" \
  -b cookies.txt \
  -d '{
    "title": "Porsche 911 GT3",
    "brand": "Porsche",
    "description": "High-performance sports car",
    "pricePerDay": 500,
    "image": "https://example.com/car.jpg"
  }'
```

### Search Cars
```bash
curl "http://localhost:3000/api/cars?keyword=porsche"
```

### Create Booking (Protected)
```bash
curl -X POST http://localhost:3000/api/bookings \
  -H "Content-Type: application/json" \
  -b cookies.txt \
  -d '{
    "carId": "ObjectId",
    "startDate": "2024-06-01",
    "endDate": "2024-06-05",
    "totalPrice": 2500
  }'
```

## Environment Variables

### Required
- `MONGODB_URI` - MongoDB connection string
- `JWT_SECRET` - Secret key for JWT signing

### Optional
- `PORT` - Server port (default: 3000)
- `NODE_ENV` - Environment (default: development)
- `CORS_ORIGIN` - Frontend URL for CORS (default: http://localhost:5173)

## Deployment

See the main `DEPLOYMENT_GUIDE.md` for cPanel deployment instructions.

### Production Checklist
- [ ] Change `JWT_SECRET` to a strong random string
- [ ] Set `NODE_ENV=production`
- [ ] Update `CORS_ORIGIN` to frontend URL
- [ ] Enable HTTPS (SSL certificate)
- [ ] Whitelist IP in MongoDB Atlas
- [ ] Setup PM2 or supervisor for process management
- [ ] Configure reverse proxy (nginx/Apache)
- [ ] Enable monitoring and logging

### Build for Production
```bash
npm run build  # Creates dist/server.cjs
npm start      # Runs compiled version
```

## Error Handling

Standard HTTP status codes:
- `200` - OK
- `201` - Created
- `400` - Bad Request
- `401` - Unauthorized
- `403` - Forbidden
- `404` - Not Found
- `500` - Server Error

Error response format:
```json
{
  "message": "Error description"
}
```

## Security Features

- **Password Hashing:** bcrypt with 10 salt rounds
- **JWT Protection:** Tokens expire in 30 days
- **CORS:** Configurable origin
- **HTTP-only Cookies:** Prevents XSS attacks
- **Input Validation:** Required fields checked
- **Authorization:** User ownership verified for updates/deletes

## Performance Optimization

- MongoDB connection pooling
- Efficient indexes on searchable fields
- Lean queries where appropriate
- Error recovery with automatic reconnection

## Dependencies

### Production
- express 4.21+ - Web framework
- mongoose 9.6+ - MongoDB ODM
- bcrypt 6.0+ - Password hashing
- jsonwebtoken 9.0+ - JWT signing
- cookie-parser 1.4+ - Cookie handling
- cors 2.8+ - CORS middleware
- dotenv 17.2+ - Environment variables

### Development
- typescript 5.8+ - Type safety
- tsx 4.21+ - Dynamic TypeScript execution
- esbuild 0.25+ - Fast bundling
- @types/* - TypeScript definitions

## Common Issues

### MongoDB Connection Failed
- Check MONGODB_URI format
- Verify IP is whitelisted in MongoDB Atlas
- Test connection: `node -e "require('mongoose').connect(process.env.MONGODB_URI)"`

### JWT Token Expired
- Frontend needs to handle 401 and redirect to login
- Tokens expire in 30 days

### CORS Errors
- Update `CORS_ORIGIN` in .env
- Frontend and backend domains must match exactly

### Port Already in Use
- Change `PORT` in .env
- Or kill existing process: `lsof -i :3000 | kill -9`

## License

Proprietary - DriveFleet Project
