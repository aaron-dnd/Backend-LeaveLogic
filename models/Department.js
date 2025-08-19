const mongoose = require('mongoose');

const departmentSchema = new mongoose.Schema({
  name: {
    type: String,
    required: [true, 'Department name is required'],
    unique: true,
    trim: true,
    maxlength: [100, 'Department name cannot exceed 100 characters']
  },
  description: {
    type: String,
    trim: true,
    maxlength: [500, 'Description cannot exceed 500 characters']
  },
  head: {
    type: mongoose.Schema.ObjectId,
    ref: 'User'
  },
  budget: {
    type: Number,
    min: 0
  },
  location: {
    type: String,
    trim: true
  },
  isActive: {
    type: Boolean,
    default: true
  },
  employeeCount: {
    type: Number,
    default: 0
  },
  leavePolicy: {
    annual: {
      defaultDays: { type: Number, default: 25 },
      maxCarryOver: { type: Number, default: 5 }
    },
    sick: {
      defaultDays: { type: Number, default: 10 },
      requiresCertificate: { type: Boolean, default: false },
      certificateAfterDays: { type: Number, default: 3 }
    },
    personal: {
      defaultDays: { type: Number, default: 5 }
    }
  }
}, {
  timestamps: true,
  toJSON: { virtuals: true },
  toObject: { virtuals: true }
});

// Virtual for employees in this department
departmentSchema.virtual('employees', {
  ref: 'User',
  localField: '_id',
  foreignField: 'department',
  justOne: false
});

// Pre-save middleware to update employee count
departmentSchema.pre('save', async function(next) {
  if (this.isNew) {
    this.employeeCount = 0;
  }
  next();
});

// Static method to update employee counts
departmentSchema.statics.updateEmployeeCounts = async function() {
  const User = mongoose.model('User');
  
  const counts = await User.aggregate([
    { $match: { isActive: true } },
    { $group: { _id: '$department', count: { $sum: 1 } } }
  ]);

  for (const count of counts) {
    await this.updateOne(
      { name: count._id },
      { employeeCount: count.count }
    );
  }
};

// Index for better performance
departmentSchema.index({ name: 1 });
departmentSchema.index({ isActive: 1 });

module.exports = mongoose.model('Department', departmentSchema);
