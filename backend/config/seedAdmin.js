import User from '../models/User.js';

export const DEFAULT_ADMIN_EMAIL = process.env.ADMIN_EMAIL || 'admin@cineverse.local';
export const DEFAULT_ADMIN_PASSWORD = process.env.ADMIN_PASSWORD || 'Admin123!';

export async function seedDefaultAdmin() {
  try {
    if (process.env.NODE_ENV === 'production') {
      console.log('Skipping admin seed in production environment');
      return null;
    }

    const existingAdmin = await User.findByEmail(DEFAULT_ADMIN_EMAIL);

    if (existingAdmin) {
      console.log('✓ Admin user already exists');
      return existingAdmin;
    }

    console.log('👤 Creating default admin user for development');
    console.log(`   Email: ${DEFAULT_ADMIN_EMAIL} | Password: ${DEFAULT_ADMIN_PASSWORD}`);

    const admin = await User.create({
      username: 'Admin',
      email: DEFAULT_ADMIN_EMAIL,
      password: DEFAULT_ADMIN_PASSWORD,
      role: 'admin',
    });

    console.log('✓ Admin user created successfully');
    return admin;
  } catch (error) {
    console.error('⚠️  Error during admin seeding:', error.message);
    return null;
  }
}
