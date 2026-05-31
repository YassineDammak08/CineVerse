import 'dotenv/config';
import mongoose from 'mongoose';

console.log('🧪 Testing MongoDB Connection...');
console.log('MONGODB_URI:', process.env.MONGODB_URI ? '✓ Set' : '✗ Not set');
console.log('NODE_ENV:', process.env.NODE_ENV || 'development');
console.log('PORT:', process.env.PORT || 5000);

async function test() {
  try {
    console.log('\n📡 Attempting connection...');
    await mongoose.connect(process.env.MONGODB_URI, {
      serverSelectionTimeoutMS: 10000,
      socketTimeoutMS: 45000,
      retryWrites: true,
    });
    
    console.log('✅ MongoDB Connection: SUCCESS');
    console.log('📊 Database:', mongoose.connection.name);
    console.log('🌍 Host:', mongoose.connection.host);
    
    const collections = await mongoose.connection.db.listCollections().toArray();
    console.log('📚 Collections:', collections.map(c => c.name).join(', ') || 'None yet');
    
    await mongoose.disconnect();
    console.log('\n✅ All tests passed!');
    process.exit(0);
  } catch (error) {
    console.error('❌ MongoDB Connection FAILED');
    console.error('Error:', error.message);
    console.error('\nTroubleshooting:');
    console.error('1. Check MONGODB_URI in .env is correct');
    console.error('2. Verify credentials are URL-encoded (% signs)');
    console.error('3. Check MongoDB Atlas IP whitelist includes your IP');
    console.error('4. Try pinging the host');
    process.exit(1);
  }
}

test();
