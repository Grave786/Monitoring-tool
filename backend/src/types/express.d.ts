import { TokenPayload } from '../utils/auth.js';
import { IComputer } from '../models/Computer.js';

declare global {
  namespace Express {
    interface Request {
      user?: TokenPayload;
      organisationId?: string;
      device?: IComputer;
    }
  }
}

export {};
