import type { Request, Response, NextFunction } from 'express';
import { adminAuth } from '../lib/firebase-admin.ts';
import { getOrCreateUser } from '../db/queries.ts';

export interface AuthUserContext {
  uid: string;
  email: string;
  displayName: string;
  dbUserId: number;
  role: string;
  isActive: boolean;
}

export interface AuthRequest extends Request {
  authUser?: AuthUserContext;
}

export const requireAuth = async (
  req: AuthRequest,
  res: Response,
  next: NextFunction
) => {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    return res.status(401).json({ error: 'Autentikasi diperlukan. Silakan masuk terlebih dahulu.' });
  }

  const token = authHeader.split('Bearer ')[1];
  try {
    const decoded = await adminAuth.verifyIdToken(token);
    const email = decoded.email || '';
    const displayName = decoded.name || email.split('@')[0] || 'Pengguna';
    const dbUser = await getOrCreateUser(decoded.uid, email, displayName);

    if (!dbUser.isActive) {
      return res.status(403).json({ error: 'Akun ini sedang dinonaktifkan oleh pemilik kebun.' });
    }

    req.authUser = {
      uid: decoded.uid,
      email: dbUser.email,
      displayName: dbUser.displayName,
      dbUserId: dbUser.id,
      role: dbUser.role,
      isActive: dbUser.isActive,
    };
    next();
  } catch (error) {
    console.error('Token verification failed:', error);
    return res.status(401).json({ error: 'Sesi tidak valid atau telah berakhir.' });
  }
};

export const optionalAuth = async (
  req: AuthRequest,
  _res: Response,
  next: NextFunction
) => {
  const authHeader = req.headers.authorization;
  if (authHeader && authHeader.startsWith('Bearer ')) {
    const token = authHeader.split('Bearer ')[1];
    try {
      const decoded = await adminAuth.verifyIdToken(token);
      const email = decoded.email || '';
      const displayName = decoded.name || email.split('@')[0] || 'Pengguna';
      const dbUser = await getOrCreateUser(decoded.uid, email, displayName);
      if (dbUser.isActive) {
        req.authUser = {
          uid: decoded.uid,
          email: dbUser.email,
          displayName: dbUser.displayName,
          dbUserId: dbUser.id,
          role: dbUser.role,
          isActive: dbUser.isActive,
        };
      }
    } catch {
      // Guest checkout continues gracefully if optional token is stale
    }
  }
  next();
};

export const requireAdmin = (
  req: AuthRequest,
  res: Response,
  next: NextFunction
) => {
  if (!req.authUser) {
    return res.status(401).json({ error: 'Autentikasi admin diperlukan.' });
  }
  if (req.authUser.role !== 'owner' && req.authUser.role !== 'staff') {
    return res.status(403).json({
      error: 'Akses ditolak. Hanya Pemilik atau Staf Kebun yang dapat membuka panel admin.',
    });
  }
  next();
};
