import mongoose from 'mongoose';

export function validateObjectId(paramName) {
  return (req, res, next) => {
    const id = req.params[paramName];
    
    if (!id) {
      res.status(400).json({ message: `Missing required parameter: ${paramName}` });
      return;
    }

    if (!mongoose.Types.ObjectId.isValid(id)) {
      res.status(400).json({ message: `Invalid ${paramName}: must be a valid ID` });
      return;
    }

    next();
  };
}

export function validateNumericId(paramName) {
  return (req, res, next) => {
    const id = req.params[paramName];
    
    if (!id) {
      res.status(400).json({ message: `Missing required parameter: ${paramName}` });
      return;
    }

    const numId = Number(id);
    if (!Number.isFinite(numId)) {
      res.status(400).json({ message: `Invalid ${paramName}: must be a number` });
      return;
    }

    req.params[paramName] = numId;
    next();
  };
}

export function sanitizeString(input, maxLength = 1000) {
  if (typeof input !== 'string') return '';
  
  return input
    .trim()
    .slice(0, maxLength)
    .replace(/[<>]/g, '');
}
