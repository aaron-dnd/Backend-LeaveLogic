const nodemailer = require('nodemailer');

// Create transporter
const createTransporter = () => {
  return nodemailer.createTransporter({
    service: process.env.EMAIL_SERVICE || 'gmail',
    auth: {
      user: process.env.EMAIL_USER,
      pass: process.env.EMAIL_PASS
    }
  });
};

// Send email helper
const sendEmail = async (options) => {
  try {
    if (!process.env.EMAIL_USER || !process.env.EMAIL_PASS) {
      console.log('📧 Email service not configured. Email would have been sent:', options.subject);
      return { success: true, message: 'Email service not configured' };
    }

    const transporter = createTransporter();
    
    const mailOptions = {
      from: `LeaveLogic <${process.env.EMAIL_USER}>`,
      to: options.to,
      subject: options.subject,
      html: options.html,
      text: options.text
    };

    const result = await transporter.sendMail(mailOptions);
    console.log('✅ Email sent successfully:', result.messageId);
    
    return { success: true, messageId: result.messageId };
  } catch (error) {
    console.error('❌ Email send failed:', error);
    return { success: false, error: error.message };
  }
};

// Leave notification templates
const sendLeaveNotification = async (employee, leave, action) => {
  const actionMessages = {
    submitted: {
      subject: 'Leave Request Submitted',
      title: 'Leave Request Submitted Successfully',
      message: 'Your leave request has been submitted and is pending approval.'
    },
    approved: {
      subject: 'Leave Request Approved',
      title: 'Leave Request Approved',
      message: 'Great news! Your leave request has been approved.'
    },
    rejected: {
      subject: 'Leave Request Rejected',
      title: 'Leave Request Rejected',
      message: 'We regret to inform you that your leave request has been rejected.'
    },
    cancelled: {
      subject: 'Leave Request Cancelled',
      title: 'Leave Request Cancelled',
      message: 'Your leave request has been cancelled.'
    }
  };

  const actionData = actionMessages[action];
  if (!actionData) return;

  const html = `
    <!DOCTYPE html>
    <html>
    <head>
      <meta charset="utf-8">
      <title>${actionData.subject}</title>
      <style>
        body { font-family: Arial, sans-serif; line-height: 1.6; color: #333; }
        .container { max-width: 600px; margin: 0 auto; padding: 20px; }
        .header { background: linear-gradient(135deg, #3b82f6, #1d4ed8); color: white; padding: 30px; text-align: center; }
        .content { padding: 30px; background: #f9f9f9; }
        .details { background: white; padding: 20px; border-radius: 8px; margin: 20px 0; }
        .footer { text-align: center; padding: 20px; color: #666; font-size: 12px; }
        .status { display: inline-block; padding: 8px 16px; border-radius: 20px; font-weight: bold; text-transform: uppercase; }
        .status.approved { background: #d1fae5; color: #065f46; }
        .status.rejected { background: #fee2e2; color: #991b1b; }
        .status.pending { background: #fef3c7; color: #92400e; }
      </style>
    </head>
    <body>
      <div class="container">
        <div class="header">
          <h1>LeaveLogic</h1>
          <h2>${actionData.title}</h2>
        </div>
        
        <div class="content">
          <p>Hi ${employee.name},</p>
          <p>${actionData.message}</p>
          
          <div class="details">
            <h3>Leave Request Details:</h3>
            <table style="width: 100%; border-collapse: collapse;">
              <tr>
                <td style="padding: 8px; font-weight: bold;">Leave Type:</td>
                <td style="padding: 8px;">${leave.leaveType.charAt(0).toUpperCase() + leave.leaveType.slice(1)}</td>
              </tr>
              <tr>
                <td style="padding: 8px; font-weight: bold;">Duration:</td>
                <td style="padding: 8px;">${new Date(leave.startDate).toLocaleDateString()} - ${new Date(leave.endDate).toLocaleDateString()}</td>
              </tr>
              <tr>
                <td style="padding: 8px; font-weight: bold;">Total Days:</td>
                <td style="padding: 8px;">${leave.totalDays} day(s)</td>
              </tr>
              <tr>
                <td style="padding: 8px; font-weight: bold;">Status:</td>
                <td style="padding: 8px;"><span class="status ${leave.status}">${leave.status}</span></td>
              </tr>
              ${leave.managerComments ? `
              <tr>
                <td style="padding: 8px; font-weight: bold;">Manager Comments:</td>
                <td style="padding: 8px;">${leave.managerComments}</td>
              </tr>
              ` : ''}
            </table>
          </div>
          
          <p>You can view your leave requests and manage your account by logging into the LeaveLogic system.</p>
        </div>
        
        <div class="footer">
          <p>This is an automated message from LeaveLogic. Please do not reply to this email.</p>
          <p>&copy; 2025 LeaveLogic. All rights reserved.</p>
        </div>
      </div>
    </body>
    </html>
  `;

  return await sendEmail({
    to: employee.email,
    subject: `LeaveLogic - ${actionData.subject}`,
    html
  });
};

// Manager notification for pending approvals
const sendManagerNotification = async (manager, employee, leave) => {
  const html = `
    <!DOCTYPE html>
    <html>
    <head>
      <meta charset="utf-8">
      <title>New Leave Request - Pending Approval</title>
      <style>
        body { font-family: Arial, sans-serif; line-height: 1.6; color: #333; }
        .container { max-width: 600px; margin: 0 auto; padding: 20px; }
        .header { background: linear-gradient(135deg, #f59e0b, #d97706); color: white; padding: 30px; text-align: center; }
        .content { padding: 30px; background: #f9f9f9; }
        .details { background: white; padding: 20px; border-radius: 8px; margin: 20px 0; }
        .footer { text-align: center; padding: 20px; color: #666; font-size: 12px; }
        .action-btn { display: inline-block; padding: 12px 24px; background: #3b82f6; color: white; text-decoration: none; border-radius: 8px; font-weight: bold; }
      </style>
    </head>
    <body>
      <div class="container">
        <div class="header">
          <h1>LeaveLogic</h1>
          <h2>New Leave Request - Pending Approval</h2>
        </div>
        
        <div class="content">
          <p>Hi ${manager.name},</p>
          <p>You have a new leave request from <strong>${employee.name}</strong> that requires your approval.</p>
          
          <div class="details">
            <h3>Leave Request Details:</h3>
            <table style="width: 100%; border-collapse: collapse;">
              <tr>
                <td style="padding: 8px; font-weight: bold;">Employee:</td>
                <td style="padding: 8px;">${employee.name} (${employee.employeeId})</td>
              </tr>
              <tr>
                <td style="padding: 8px; font-weight: bold;">Leave Type:</td>
                <td style="padding: 8px;">${leave.leaveType.charAt(0).toUpperCase() + leave.leaveType.slice(1)}</td>
              </tr>
              <tr>
                <td style="padding: 8px; font-weight: bold;">Duration:</td>
                <td style="padding: 8px;">${new Date(leave.startDate).toLocaleDateString()} - ${new Date(leave.endDate).toLocaleDateString()}</td>
              </tr>
              <tr>
                <td style="padding: 8px; font-weight: bold;">Total Days:</td>
                <td style="padding: 8px;">${leave.totalDays} day(s)</td>
              </tr>
              <tr>
                <td style="padding: 8px; font-weight: bold;">Reason:</td>
                <td style="padding: 8px;">${leave.reason}</td>
              </tr>
            </table>
          </div>
          
          <p style="text-align: center;">
            <a href="${process.env.FRONTEND_URL}/approvals" class="action-btn">Review Request</a>
          </p>
          
          <p>Please review this request and take appropriate action through the LeaveLogic system.</p>
        </div>
        
        <div class="footer">
          <p>This is an automated message from LeaveLogic. Please do not reply to this email.</p>
          <p>&copy; 2025 LeaveLogic. All rights reserved.</p>
        </div>
      </div>
    </body>
    </html>
  `;

  return await sendEmail({
    to: manager.email,
    subject: 'LeaveLogic - New Leave Request Pending Approval',
    html
  });
};

module.exports = {
  sendEmail,
  sendLeaveNotification,
  sendManagerNotification
};
