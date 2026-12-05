const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function isValidUuid(value) {
  return typeof value === 'string' && UUID_REGEX.test(value);
}

export function validateUuid(paramName) {
  return (req, res, next) => {
    const id = req.params[paramName];

    if (!id) {
      res.status(400).json({ message: `Missing required parameter: ${paramName}` });
      return;
    }

    if (!isValidUuid(id)) {
      res.status(400).json({ message: `Invalid ${paramName}: must be a valid UUID` });
      return;
    }

    next();
  };
}
