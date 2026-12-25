// Explain a database start-up failure without printing the address or any part of it.
export function databaseErrorHint(error, uri = '') {
  if (error.name === 'MongooseServerSelectionError') return 'MongoDB connection failed. Check MONGODB_URI, database availability, and network access.';
  if (error.name === 'MongoServerError' && [18, 8000].includes(error.code)) return 'Database login rejected: the username or password in MONGODB_URI is wrong.';
  const problems = [];
  if (/\s/.test(uri)) problems.push('contains a space or line break');
  if (/["'`]/.test(uri)) problems.push('contains quote marks');
  if (/^\s*MONGODB_URI/i.test(uri)) problems.push('includes the setting name');
  if (!/^mongodb(\+srv)?:\/\//.test(uri)) problems.push('does not start with mongodb+srv://');
  if ((uri.match(/mongodb(\+srv)?:\/\//g) || []).length > 1) problems.push('contains the address twice');
  if ((uri.match(/@/g) || []).length !== 1) problems.push('must contain exactly one @ sign');
  if (/[<>]/.test(uri)) problems.push('contains < or >');
  if (/:(PASSWORD|<?db_password>?)@/i.test(uri)) problems.push('still has the PASSWORD placeholder');
  if (/^mongodb(\+srv)?:\/\/[^@]*[/?#\[\]]/.test(uri)) problems.push('has a special character in the password');
  if (problems.length) return `MONGODB_URI is not valid: it ${problems.join('; it ')}.`;
  return `Database setup failed (${error.name}${error.code ? ` ${error.code}` : ''}). Check MONGODB_URI and credentials.`;
}
