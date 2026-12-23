import path from 'path';

export type RoleKey = 'farmer' | 'mill' | 'maker' | 'importer' | 'admin';

/** Demo accounts are read from .env, never written in the code. */
export const users: Record<RoleKey, { id: string; password: string }> = {
  farmer: { id: process.env.FARMER_ID || 'farmer1', password: process.env.FARMER_PASSWORD || '' },
  mill: { id: process.env.MILL_ID || 'mill1', password: process.env.MILL_PASSWORD || '' },
  maker: { id: process.env.MAKER_ID || 'maker1', password: process.env.MAKER_PASSWORD || '' },
  importer: { id: process.env.IMPORTER_ID || 'import1', password: process.env.IMPORTER_PASSWORD || '' },
  admin: { id: process.env.ADMIN_ID || 'admin1', password: process.env.ADMIN_PASSWORD || '' },
};

export const authFile = (role: RoleKey) => path.join(__dirname, '..', '.auth', `${role}.json`);
