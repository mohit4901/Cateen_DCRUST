/**
 * PM2 Ecosystem Config for Hostinger KVM 2 (2 vCPU, 8 GB RAM, 100 GB NVMe)
 * Runs API + Socket.IO and BullMQ/Outbox Worker as TWO separate supervised processes.
 *
 * Usage:
 *   pm2 start ecosystem.config.cjs --env production
 *   pm2 save && pm2 startup
 */
module.exports = {
  apps: [
    {
      name: 'sadda-adda-api',
      cwd: './server',
      script: 'server.js',
      instances: 1, // Single instance until Redis Socket.IO adapter is verified across multiple instances
      exec_mode: 'fork',
      autorestart: true,
      max_memory_restart: '768M',
      kill_timeout: 12000,
      listen_timeout: 10000,
      env_production: {
        NODE_ENV: 'production',
        PORT: 5000,
      },
      out_file: './logs/api-out.log',
      error_file: './logs/api-err.log',
      merge_logs: true,
      time: true,
    },
    {
      name: 'sadda-adda-worker',
      cwd: './server',
      script: 'worker.js',
      instances: 1,
      exec_mode: 'fork',
      autorestart: true,
      max_memory_restart: '512M',
      kill_timeout: 15000,
      env_production: {
        NODE_ENV: 'production',
      },
      out_file: './logs/worker-out.log',
      error_file: './logs/worker-err.log',
      merge_logs: true,
      time: true,
    },
  ],
};
