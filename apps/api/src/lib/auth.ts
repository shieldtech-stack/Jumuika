import jwt from "jsonwebtoken";

export type AuthTokenPayload = {
  userId: string;
  phone: string;
  name: string;
};

const JWT_SECRET = process.env.JWT_SECRET || "dev-only-change-me-in-production-please";

export function signToken(payload: AuthTokenPayload): string {
  return jwt.sign(payload, JWT_SECRET, { expiresIn: "7d" });
}

export function verifyToken(token: string): AuthTokenPayload {
  return jwt.verify(token, JWT_SECRET) as AuthTokenPayload;
}
