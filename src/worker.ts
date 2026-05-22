import { SignJWT, jwtVerify } from 'jose';
import * as bcrypt from 'bcryptjs';
import {
  deleteOne,
  findMany,
  findOne,
  insertOne,
  normalizeDocument,
  oid,
  updateOne,
  MongoDataApiEnv,
} from './lib/mongoDataApi';

interface Env extends MongoDataApiEnv {
  JWT_SECRET: string;
  CORS_ORIGIN?: string;
  NODE_ENV?: string;
}

const MAX_AGE_SECONDS = 30 * 24 * 60 * 60;

const getCorsHeaders = (env: Env) => {
  const origin = env.CORS_ORIGIN || '*';
  return {
    'Access-Control-Allow-Origin': origin,
    'Access-Control-Allow-Credentials': 'true',
    'Access-Control-Allow-Methods': 'GET,POST,PUT,DELETE,OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type,Authorization',
  };
};

const json = (body: any, status = 200, env?: Env, extraHeaders: Record<string, string> = {}) => {
  const headers: Record<string, string> = {
    'Content-Type': 'application/json;charset=UTF-8',
    ...getCorsHeaders(env as Env),
    ...extraHeaders,
  };
  return new Response(JSON.stringify(body), { status, headers });
};

const createCookieString = (name: string, value: string, env: Env, expires?: Date) => {
  const cookieParts = [`${name}=${encodeURIComponent(value)}`, 'Path=/', 'HttpOnly'];
  if (env.NODE_ENV === 'production') {
    cookieParts.push('Secure', 'SameSite=None');
  } else {
    cookieParts.push('SameSite=Lax');
  }
  if (expires) {
    cookieParts.push(`Expires=${expires.toUTCString()}`);
  } else {
    cookieParts.push(`Max-Age=${MAX_AGE_SECONDS}`);
  }
  return cookieParts.join('; ');
};

const parseCookies = (request: Request) => {
  const cookieHeader = request.headers.get('Cookie') || '';
  return Object.fromEntries(
    cookieHeader
      .split(';')
      .map((cookie) => cookie.trim())
      .filter(Boolean)
      .map((cookie) => {
        const [name, ...rest] = cookie.split('=');
        return [name, decodeURIComponent(rest.join('='))];
      })
  );
};

const createJwt = async (userId: string, env: Env) => {
  return await new SignJWT({ id: userId })
    .setProtectedHeader({ alg: 'HS256' })
    .setExpirationTime('30d')
    .sign(new TextEncoder().encode(env.JWT_SECRET));
};

const verifyJwt = async (token: string, env: Env) => {
  const verified = await jwtVerify(token, new TextEncoder().encode(env.JWT_SECRET));
  return verified.payload as { id: string };
};

const requireAuth = async (request: Request, env: Env) => {
  const cookies = parseCookies(request);
  const token = cookies.jwt;
  if (!token) {
    return null;
  }

  try {
    const payload = await verifyJwt(token, env);
    const user = await findOne(env, 'users', { _id: oid(payload.id) }, { password: 0 });
    return user;
  } catch {
    return null;
  }
};

const handleOptions = (request: Request, env: Env) => {
  return new Response(null, {
    status: 204,
    headers: getCorsHeaders(env),
  });
};

const extractIdFromPath = (pathname: string, prefix: string) => {
  const match = pathname.match(new RegExp(`^${prefix}/([^/]+)$`));
  return match ? match[1] : null;
};

const normalizeUser = (user: any) => {
  if (!user) return null;
  const { password, ...rest } = user;
  return rest;
};

const attachAddedBy = async (car: any, env: Env) => {
  if (!car || !car.addedBy) {
    return car;
  }
  const addedBy = await findOne(env, 'users', { _id: oid(car.addedBy) }, { password: 0 });
  return { ...car, addedBy: addedBy ? { _id: addedBy._id, name: addedBy.name } : null };
};

const attachCarToBooking = async (booking: any, env: Env) => {
  if (!booking || !booking.car) {
    return booking;
  }
  const car = await findOne(env, 'cars', { _id: oid(booking.car) });
  return { ...booking, car: car ? await attachAddedBy(car, env) : null };
};

const handleRequest = async (request: Request, env: Env) => {
  if (request.method === 'OPTIONS') {
    return handleOptions(request, env);
  }

  const url = new URL(request.url);
  const pathname = url.pathname;
  const method = request.method;

  if (pathname === '/api/health' && method === 'GET') {
    return json({ status: 'ok', timestamp: new Date().toISOString() }, 200, env);
  }

  if (pathname === '/api/auth/register' && method === 'POST') {
    const body = (await request.json().catch(() => ({}))) as Record<string, any>;
    const { name, email, password } = body;
    if (!name || !email || !password) {
      return json({ message: 'Name, email, and password are required' }, 400, env);
    }

    const existingUser = await findOne(env, 'users', { email });
    if (existingUser) {
      return json({ message: 'User already exists' }, 400, env);
    }

    const passwordHash = await bcrypt.hash(password, 10);
    const userId = await insertOne(env, 'users', {
      name,
      email,
      password: passwordHash,
      role: 'user',
      createdAt: { $date: new Date().toISOString() },
      updatedAt: { $date: new Date().toISOString() },
    });

    const token = await createJwt(userId, env);
    const user = await findOne(env, 'users', { _id: oid(userId) }, { password: 0 });

    return json(
      { ...normalizeUser(user), _id: userId },
      201,
      env,
      {
        'Set-Cookie': createCookieString('jwt', token, env),
      }
    );
  }

  if (pathname === '/api/auth/login' && method === 'POST') {
    const body = (await request.json().catch(() => ({}))) as Record<string, any>;
    const { email, password } = body;
    if (!email || !password) {
      return json({ message: 'Email and password are required' }, 400, env);
    }

    const user = await findOne(env, 'users', { email });
    if (!user || !user.password) {
      return json({ message: 'Invalid email or password' }, 401, env);
    }

    const passwordMatches = await bcrypt.compare(password, user.password);
    if (!passwordMatches) {
      return json({ message: 'Invalid email or password' }, 401, env);
    }

    const token = await createJwt(user._id, env);
    return json(
      normalizeUser(user),
      200,
      env,
      {
        'Set-Cookie': createCookieString('jwt', token, env),
      }
    );
  }

  if (pathname === '/api/auth/logout' && method === 'POST') {
    return json(
      { message: 'Logged out successfully' },
      200,
      env,
      {
        'Set-Cookie': createCookieString('jwt', '', env, new Date(0)),
      }
    );
  }

  if (pathname === '/api/auth/me' && method === 'GET') {
    const user = await requireAuth(request, env);
    if (!user) {
      return json({ message: 'Not authorized, no token' }, 401, env);
    }
    return json(user, 200, env);
  }

  if (pathname === '/api/cars' && method === 'GET') {
    const keyword = url.searchParams.get('keyword') || '';
    const filter = keyword
      ? {
          $or: [
            { title: { $regex: keyword, $options: 'i' } },
            { brand: { $regex: keyword, $options: 'i' } },
            { description: { $regex: keyword, $options: 'i' } },
          ],
        }
      : {};

    const cars = await findMany(env, 'cars', filter, undefined, { createdAt: -1 });
    const populatedCars = await Promise.all(cars.map((car) => attachAddedBy(car, env)));
    return json(populatedCars, 200, env);
  }

  if (pathname.startsWith('/api/cars/') && method === 'GET') {
    const carId = extractIdFromPath(pathname, '/api/cars');
    if (!carId) {
      return json({ message: 'Car ID is required' }, 400, env);
    }

    const car = await findOne(env, 'cars', { _id: oid(carId) });
    if (!car) {
      return json({ message: 'Car not found' }, 404, env);
    }

    return json(await attachAddedBy(car, env), 200, env);
  }

  if (pathname === '/api/cars' && method === 'POST') {
    const user = await requireAuth(request, env);
    if (!user) {
      return json({ message: 'Not authorized' }, 401, env);
    }

    const body = (await request.json().catch(() => ({}))) as Record<string, any>;
    const carData = {
      ...body,
      addedBy: oid(user._id),
      bookingCount: body.bookingCount ?? 0,
      isAvailable: body.isAvailable ?? true,
      createdAt: { $date: new Date().toISOString() },
      updatedAt: { $date: new Date().toISOString() },
    };

    const carId = await insertOne(env, 'cars', carData);
    const car = await findOne(env, 'cars', { _id: oid(carId) });
    return json(await attachAddedBy(car, env), 201, env);
  }

  if (pathname.startsWith('/api/cars/') && (method === 'PUT' || method === 'DELETE')) {
    const user = await requireAuth(request, env);
    if (!user) {
      return json({ message: 'Not authorized' }, 401, env);
    }

    const carId = extractIdFromPath(pathname, '/api/cars');
    if (!carId) {
      return json({ message: 'Car ID is required' }, 400, env);
    }

    const car = await findOne(env, 'cars', { _id: oid(carId) });
    if (!car) {
      return json({ message: 'Car not found' }, 404, env);
    }

    const isOwner = car.addedBy === user._id;
    if (!isOwner && user.role !== 'admin') {
      return json({ message: 'Not authorized to manage this car' }, 403, env);
    }

    if (method === 'PUT') {
      const body = (await request.json().catch(() => ({}))) as Record<string, any>;
      const updatePayload = {
        ...body,
        updatedAt: { $date: new Date().toISOString() },
      };
      await updateOne(env, 'cars', { _id: oid(carId) }, { $set: updatePayload });
      const updatedCar = await findOne(env, 'cars', { _id: oid(carId) });
      return json(await attachAddedBy(updatedCar, env), 200, env);
    }

    await deleteOne(env, 'cars', { _id: oid(carId) });
    return json({ message: 'Car removed' }, 200, env);
  }

  if (pathname === '/api/bookings' && method === 'POST') {
    const user = await requireAuth(request, env);
    if (!user) {
      return json({ message: 'Not authorized' }, 401, env);
    }

    const body = (await request.json().catch(() => ({}))) as Record<string, any>;
    const { carId, startDate, endDate, totalPrice } = body;

    if (!carId || !startDate || !endDate || totalPrice == null) {
      return json({ message: 'All booking fields are required' }, 400, env);
    }

    const bookingId = await insertOne(env, 'bookings', {
      user: oid(user._id),
      car: oid(carId),
      startDate: { $date: new Date(startDate).toISOString() },
      endDate: { $date: new Date(endDate).toISOString() },
      totalPrice,
      status: 'confirmed',
      createdAt: { $date: new Date().toISOString() },
      updatedAt: { $date: new Date().toISOString() },
    });

    await updateOne(env, 'cars', { _id: oid(carId) }, { $inc: { bookingCount: 1 } });
    const booking = await findOne(env, 'bookings', { _id: oid(bookingId) });
    return json(await attachCarToBooking(booking, env), 201, env);
  }

  if (pathname === '/api/bookings/mine' && method === 'GET') {
    const user = await requireAuth(request, env);
    if (!user) {
      return json({ message: 'Not authorized' }, 401, env);
    }
    const bookings = await findMany(env, 'bookings', { user: oid(user._id) }, undefined, { createdAt: -1 });
    const populatedBookings = await Promise.all(bookings.map((booking) => attachCarToBooking(booking, env)));
    return json(populatedBookings, 200, env);
  }

  return json({ message: 'Route not found' }, 404, env);
};

export default {
  async fetch(request: Request, env: Env) {
    try {
      return await handleRequest(request, env);
    } catch (error: any) {
      const message = error?.message || 'Internal worker error';
      return json({ message }, 500, env);
    }
  },
};
