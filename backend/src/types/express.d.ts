import { TokenPayload } from '../utils/auth.js';
import { Permission } from '../config/permissions.js';
import { IComputer } from '../models/Computer.js';

export interface AuthenticatedRequestUser extends TokenPayload {
  permissions?: Permission[];
}

declare global {
  namespace Express {
    interface Request {
      user?: AuthenticatedRequestUser;
      organisationId?: string;
      device?: IComputer;
    }
  }
}

export {};
