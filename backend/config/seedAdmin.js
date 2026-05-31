import User from '../models/User.js';

export async function seedDefaultAdmin() {
  try {
    if (process.env.NODE_ENV === 'production') {
      console.log('Skipping admin seed in production environment');
      return null;
    }

    const adminEmail = 'admin@cineverse.local';
    const existingAdmin = await User.findOne({ email: adminEmail });

    if (existingAdmin) {
      console.log('✓ Admin user already exists');
      return existingAdmin;
    }

    console.log('👤 Creating default admin user for development');
    console.log('   Email: admin@cineverse.local | Password: Admin123!');
    
    const admin = await User.create({
      username: 'Admin',
      email: adminEmail,
      password: 'Admin123!',
      role: 'admin',
    });

    console.log('✓ Admin user created successfully');
    return admin;
  } catch (error) {
    console.error('⚠️  Error during admin seeding:', error.message);
    return null;
  }
}