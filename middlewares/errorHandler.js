const { sanitizeErrorMessage } = require('../utils/adminHelpers');

function notFoundHandler(req, res, next) {
  res.status(404).json({
    success: false,
    message: 'Requested resource was not found.'
  });
}

function errorHandler(err, req, res, next) {
  console.error('Unhandled Application Error:', err);

  const statusCode = err.statusCode || 500;
  const message = statusCode >= 500 ? sanitizeErrorMessage(err) : (err.message || 'Invalid request.');

  res.status(statusCode).json({
    success: false,
    message
  });
}

module.exports = {
  notFoundHandler,
  errorHandler
};
