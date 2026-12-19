// Use the runtime's native Request, Response, URL and FormData.
import { webcrypto } from 'node:crypto';
if (!globalThis.crypto) globalThis.crypto = webcrypto;
