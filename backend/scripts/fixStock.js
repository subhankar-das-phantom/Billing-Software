require('dotenv').config();
const mongoose = require('mongoose');
const Product = require('../models/Product');
const Batch = require('../models/Batch');

async function fixStock() {
  const args = process.argv.slice(2);
  const confirmed = args.includes('--confirm-non-prod');
  const apply = args.includes('--apply');
  if (process.env.NODE_ENV === 'production' || !confirmed) {
    console.error('❌ Refusing to run fixStock.js without --confirm-non-prod (and never in production).');
    console.error('   Usage: node scripts/fixStock.js --confirm-non-prod [--apply]');
    process.exit(1);
  }
  await mongoose.connect(process.env.MONGODB_URI);
  console.log(`Connected to DB (${apply ? 'APPLY mode' : 'DRY-RUN mode'})`);
  
  const products = await Product.find({});
  let fixed = 0;
  
  for (const product of products) {
    const batches = await Batch.find({ productId: product._id, isActive: true });
    const totalBatchStock = batches.reduce((sum, b) => sum + (Number(b.remainingQty) || 0), 0);
    
    if (product.currentStockQty !== totalBatchStock) {
      console.log(`${apply ? 'Fixing' : '[DRY-RUN] Would fix'} ${product.productName}: ${product.currentStockQty} -> ${totalBatchStock}`);
      if (apply) {
        product.currentStockQty = totalBatchStock;
        product.stockVersion = (product.stockVersion || 0) + 1;
        await product.save({ validateBeforeSave: false });
      }
      fixed++;
    }
  }
  
  console.log(`${apply ? 'Fixed' : 'Would fix'} ${fixed} products.`);
  await mongoose.disconnect();
}
fixStock();
