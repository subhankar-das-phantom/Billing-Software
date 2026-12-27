require('dotenv').config();
const mongoose = require('mongoose');
const Admin = require('../models/Admin');
const connectDB = require('../config/database');

const seedAdmin = async () => {
  const args = process.argv.slice(2);
  if (process.env.NODE_ENV === 'production' || !args.includes('--confirm-non-prod')) {
    console.error('❌ Refusing to run seedAdmin.js without --confirm-non-prod (and never in production).');
    console.error('   Usage: ADMIN_EMAIL=... ADMIN_PASSWORD=... node scripts/seedAdmin.js --confirm-non-prod');
    process.exit(1);
  }
  const adminEmail = process.env.ADMIN_EMAIL;
  const adminPassword = process.env.ADMIN_PASSWORD;
  if (!adminEmail || !adminPassword || adminPassword.length < 8) {
    console.error('❌ ADMIN_EMAIL and ADMIN_PASSWORD (min 8 chars) environment variables are required.');
    process.exit(1);
  }
  try {
    await connectDB();

    // Check if admin already exists
    const existingAdmin = await Admin.findOne({ email: adminEmail });
    
    if (existingAdmin) {
      console.log('Admin user already exists');
      process.exit(0);
    }

    // Create admin
    const admin = await Admin.create({
      email: adminEmail,
      password: adminPassword,
      firmName: process.env.FIRM_NAME || 'Bharat Enterprise',
      firmAddress: '',
      firmPhone: '',
      firmGSTIN: ''
    });

    console.log('Admin user created successfully!');
    console.log('Email:', admin.email);
    
    process.exit(0);
  } catch (error) {
    console.error('Error seeding admin:', error);
    process.exit(1);
  }
};

seedAdmin();
