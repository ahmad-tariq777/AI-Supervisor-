import { connectDb, disconnectDb } from '../src/config/db.js';
import { NOTIFICATION_TYPE } from '../src/shared/constants/notificationTypes.js';
import { User } from '../src/modules/users/user.model.js';
import { notificationsService } from '../src/modules/notifications/notifications.service.js';

const [email, ...words] = process.argv.slice(2);

async function main() {
  if (!email) {
    process.stderr.write('Usage: npm run notify:test -- <user-email> [message]\n');
    return 1;
  }

  await connectDb();

  const user = await User.findOne({ email: email.trim().toLowerCase() });
  if (!user) {
    process.stderr.write(`No user with the email ${email}\n`);
    return 1;
  }

  const notification = await notificationsService.create({
    userId: user._id,
    type: NOTIFICATION_TYPE.SYSTEM,
    title: 'Test notification',
    message: words.join(' ') || 'This is a test notification from the platform.',
    link: '/notifications'
  });

  process.stdout.write(`Notification ${notification.id} sent to ${user.email}\n`);
  return 0;
}

main()
  .then(async (code) => {
    await disconnectDb();
    process.exit(code);
  })
  .catch(async (err) => {
    process.stderr.write(`Sending failed: ${err.message}\n`);
    await disconnectDb().catch(() => {});
    process.exit(1);
  });
