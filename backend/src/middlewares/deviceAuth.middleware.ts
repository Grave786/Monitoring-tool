import { Request, Response, NextFunction } from 'express';
import { Computer } from '../models/Computer.js';
import { Organisation } from '../models/Organisation.js';
import { checkUserSessionValidity } from '../utils/orgMembers.js';
import { logger } from '../utils/logger.js';

export async function authenticateDevice(req: Request, res: Response, next: NextFunction): Promise<void> {
  const token = (req.headers['x-device-token'] as string) || 
    (req.headers.authorization?.startsWith('Bearer dev_') ? req.headers.authorization.split(' ')[1] : undefined);
  const orgId = req.headers['x-organisation-id'] as string;

  if (!token) {
    res.status(401).json({
      success: false,
      message: 'Agent authentication failed. Missing X-Device-Token header.',
      errorCode: 'DEVICE_TOKEN_MISSING',
    });
    return;
  }

  try {
    const computer = await Computer.findOne({ deviceToken: token });

    if (!computer) {
      res.status(401).json({
        success: false,
        message: 'Invalid device credentials. Computer not found or token revoked.',
        errorCode: 'DEVICE_UNRECOGNIZED',
      });
      return;
    }

    if (computer.status === 'revoked') {
      res.status(403).json({
        success: false,
        message: 'Agent device has been revoked by the administrator.',
        errorCode: 'DEVICE_REVOKED',
      });
      return;
    }

    if (orgId && computer.organisationId.toString() !== orgId) {
      logger.warn(`Device ${computer._id} attempted connection under mismatched organisationId ${orgId}`);
      res.status(403).json({
        success: false,
        message: 'Device organisation mismatch detected.',
        errorCode: 'ORGANISATION_MISMATCH',
      });
      return;
    }

    const org = await Organisation.findById(computer.organisationId).select('status').lean();
    if (!org || org.status === 'suspended') {
      res.status(403).json({
        success: false,
        message: 'Organisation is suspended or unavailable.',
        errorCode: 'ORGANISATION_SUSPENDED',
      });
      return;
    }

    if (computer.assignedUserId) {
      const userCheck = await checkUserSessionValidity(computer.assignedUserId.toString());
      if (!userCheck.valid && userCheck.errorCode === 'ACCOUNT_INACTIVE') {
        res.status(403).json({
          success: false,
          message: userCheck.reason || 'Assigned user account is inactive or suspended.',
          errorCode: 'ACCOUNT_INACTIVE',
        });
        return;
      }
    }

    req.device = computer;
    req.organisationId = computer.organisationId.toString();
    next();
  } catch (error) {
    logger.error(`Device auth error: ${(error as Error).message}`);
    res.status(500).json({
      success: false,
      message: 'Internal server error validating device.',
      errorCode: 'INTERNAL_ERROR',
    });
  }
}
