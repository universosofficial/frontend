/**
 * Centralized API Endpoints Configuration
 * Automatically routes:
 * - Inside Capacitor Native Android/iOS App -> Live Production Cloud Server
 * - In local browser (localhost/127.0.0.1) -> Local Node.js backend (port 5005)
 * - In deployed web app -> Live Production Cloud Server
 */
const isCapacitorNative = typeof window !== 'undefined' && (
  Boolean((window as any).Capacitor?.isNativePlatform?.()) ||
  window.location.protocol === 'capacitor:' ||
  window.location.origin.includes('capacitor://')
);

export const isLocalHost = typeof window !== 'undefined' && 
  !isCapacitorNative &&
  (window.location.hostname === 'localhost' || window.location.hostname === '127.0.0.1');

const PRODUCTION_SERVER = 'https://aicompanion-production-12db.up.railway.app';

export const API_BASE_URL = isLocalHost 
  ? 'http://localhost:5005/api' 
  : `${PRODUCTION_SERVER}/api`;

export const SERVER_ORIGIN = isLocalHost
  ? 'http://localhost:5005'
  : PRODUCTION_SERVER;
