const mongoose = require('mongoose');

const leaveSchema = new mongoose.Schema({
  employee: {
    type: mongoose.Schema.ObjectId,
    ref: 'User',
    required: [true, 'Employee is required']
  },
  leaveType: {
    type: String,
    required: [true, 'Leave type is required'],
    enum: {
      values: ['annual', 'sick', 'personal', 'maternity', 'paternity', 'emergency', 'bereavement', 'study'],
      message: 'Please select a valid leave type'
    }
  },
  startDate: {
    type: Date,
    required: [true, 'Start date is required'],
    validate: {
      validator: function(value) {
        return value >= new Date().setHours(0, 0, 0, 0);
      },
      message: 'Start date cannot be in the past'
    }
  },
  endDate: {
    type: Date,
    required: [true, 'End date is required'],
    validate: {
      validator: function(value) {
        return value >= this.startDate;
      },
      message: 'End date must be after start date'
    }
  },
  totalDays: {
    type: Number,
    required: true
  },
  reason: {
    type: String,
    required: [true, 'Reason is required'],
    trim: true,
    minlength: [10, 'Reason must be at least 10 characters'],
    maxlength: [500, 'Reason cannot exceed 500 characters']
  },
  status: {
    type: String,
    enum: ['pending', 'approved', 'rejected', 'cancelled'],
    default: 'pending'
  },
  reviewedBy: {
    type: mongoose.Schema.ObjectId,
    ref: 'User'
  },
  reviewedAt: {
    type: Date
  },
  managerComments: {
    type: String,
    trim: true,
    maxlength: [500, 'Comments cannot exceed 500 characters']
  },
  emergencyContact: {
    name: String,
    phone: String,
    relationship: String
  },
  handoverNotes: {
    type: String,
    trim: true,
    maxlength: [1000, 'Handover notes cannot exceed 1000 characters']
  },
  attachments: [{
    filename: String,
    originalName: String,
    mimetype: String,
    size: Number,
    uploadDate: { type: Date, default: Date.now }
  }],
  priority: {
    type: String,
    enum: ['low', 'medium', 'high'],
    default: 'medium'
  },
  workDaysOnly: {
    type: Boolean,
    default: true
  },
  halfDay: {
    type: Boolean,
    default: false
  },
  halfDayPeriod: {
    type: String,
    enum: ['morning', 'afternoon'],
    required: function() {
      return this.halfDay;
    }
  },
  isRecurring: {
    type: Boolean,
    default: false
  },
  recurringPattern: {
    frequency: {
      type: String,
      enum: ['weekly', 'monthly', 'yearly']
    },
    interval: Number, // Every X weeks/months/years
    endDate: Date,
    daysOfWeek: [Number] // 0-6 (Sunday-Saturday)
  },
  coveringEmployee: {
    type: mongoose.Schema.ObjectId,
    ref: 'User'
  },
  hrNotes: {
    type: String,
    trim: true,
    maxlength: [500, 'HR notes cannot exceed 500 characters']
  },
  cancelledBy: {
    type: mongoose.Schema.ObjectId,
    ref: 'User'
  },
  cancelledAt: {
    type: Date
  },
  cancellationReason: {
    type: String,
    trim: true
  }
}, {
  timestamps: true,
  toJSON: { virtuals: true },
  toObject: { virtuals: true }
});

// Virtual for formatted date range
leaveSchema.virtual('dateRange').get(function() {
  const start = this.startDate.toLocaleDateString();
  const end = this.endDate.toLocaleDateString();
  return start === end ? start : `${start} - ${end}`;
});

// Virtual for status badge color
leaveSchema.virtual('statusColor').get(function() {
  const colors = {
    pending: '#f59e0b',
    approved: '#10b981',
    rejected: '#ef4444',
    cancelled: '#6b7280'
  };
  return colors[this.status] || '#6b7280';
});

// Pre-save middleware to calculate total days
leaveSchema.pre('save', function(next) {
  if (this.isModified('startDate') || this.isModified('endDate')) {
    const start = new Date(this.startDate);
    const end = new Date(this.endDate);
    
    if (this.workDaysOnly) {
      // Calculate work days only (excluding weekends)
      let count = 0;
      const current = new Date(start);
      
      while (current <= end) {
        const dayOfWeek = current.getDay();
        if (dayOfWeek !== 0 && dayOfWeek !== 6) { // Not Sunday (0) or Saturday (6)
          count++;
        }
        current.setDate(current.getDate() + 1);
      }
      
      this.totalDays = this.halfDay ? count * 0.5 : count;
    } else {
      // Calculate all days including weekends
      const diffTime = Math.abs(end - start);
      const diffDays = Math.ceil(diffTime / (1000 * 60 * 60 * 24)) + 1;
      this.totalDays = this.halfDay ? diffDays * 0.5 : diffDays;
    }
  }
  next();
});

// Pre-save middleware to set priority based on leave type
leaveSchema.pre('save', function(next) {
  if (this.isModified('leaveType')) {
    const highPriorityTypes = ['emergency', 'bereavement', 'maternity', 'paternity'];
    const mediumPriorityTypes = ['sick'];
    
    if (highPriorityTypes.includes(this.leaveType)) {
      this.priority = 'high';
    } else if (mediumPriorityTypes.includes(this.leaveType)) {
      this.priority = 'medium';
    } else {
      this.priority = 'low';
    }
  }
  next();
});

// Static method to get leave statistics
leaveSchema.statics.getLeaveStats = async function(employeeId, year = new Date().getFullYear()) {
  const startDate = new Date(year, 0, 1);
  const endDate = new Date(year, 11, 31, 23, 59, 59);
  
  const stats = await this.aggregate([
    {
      $match: {
        employee: mongoose.Types.ObjectId(employeeId),
        startDate: { $gte: startDate, $lte: endDate },
        status: { $in: ['approved', 'pending'] }
      }
    },
    {
      $group: {
        _id: '$leaveType',
        totalDays: { $sum: '$totalDays' },
        count: { $sum: 1 }
      }
    }
  ]);
  
  return stats;
};

// Static method to check leave conflicts
leaveSchema.statics.checkConflicts = async function(employeeId, startDate, endDate, excludeId = null) {
  const query = {
    employee: employeeId,
    status: { $in: ['approved', 'pending'] },
    $or: [
      { startDate: { $lte: endDate }, endDate: { $gte: startDate } },
      { startDate: { $gte: startDate, $lte: endDate } },
      { endDate: { $gte: startDate, $lte: endDate } }
    ]
  };
  
  if (excludeId) {
    query._id = { $ne: excludeId };
  }
  
  return await this.find(query);
};

// Instance method to check if leave can be cancelled
leaveSchema.methods.canBeCancelled = function() {
  const today = new Date();
  const startDate = new Date(this.startDate);
  
  return (
    this.status === 'pending' || 
    (this.status === 'approved' && startDate > today)
  );
};

// Instance method to check if leave can be edited
leaveSchema.methods.canBeEdited = function() {
  return this.status === 'pending';
};

// Indexes for better query performance
leaveSchema.index({ employee: 1, startDate: -1 });
leaveSchema.index({ status: 1, createdAt: -1 });
leaveSchema.index({ reviewedBy: 1, reviewedAt: -1 });
leaveSchema.index({ leaveType: 1, startDate: 1 });
leaveSchema.index({ startDate: 1, endDate: 1 });

module.exports = mongoose.model('Leave', leaveSchema);
