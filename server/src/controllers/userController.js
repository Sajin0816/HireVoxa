import { getDbMode } from '../config/db.js';
import { User } from '../models/User.js';
import { inMemoryStore } from '../services/inMemoryStore.js';
import { recordAudit } from './adminController.js';

export async function getUserSettings(req, res, next) {
  try {
    const userId = req.user?._id || req.user?.id;
    if (!userId) {
      return res.status(401).json({ success: false, message: 'Authentication required' });
    }

    const mode = getDbMode();
    if (mode === 'in-memory-demo') {
      const user = inMemoryStore.users?.find(u => String(u._id) === String(userId) || String(u.id) === String(userId));
      if (!user) return res.status(404).json({ success: false, message: 'User not found' });
      return res.json({
        success: true,
        settings: {
          name: user.name,
          email: user.email,
          role: user.role,
          companyName: user.companyName || '',
          notificationPreferences: user.settings?.notificationPreferences || {
            newCandidates: true,
            interviewReminders: true,
            weeklyReport: false
          },
          emailNotifications: user.settings?.emailNotifications !== false
        }
      });
    }

    const user = await User.findById(userId).select('-password');
    if (!user) {
      return res.status(404).json({ success: false, message: 'User not found' });
    }

    res.json({
      success: true,
      settings: {
        name: user.name,
        email: user.email,
        role: user.role,
        companyName: user.companyName || '',
        notificationPreferences: user.settings?.notificationPreferences || {
          newCandidates: true,
          interviewReminders: true,
          weeklyReport: false
        },
        emailNotifications: user.settings?.emailNotifications !== false
      }
    });
  } catch (error) {
    next(error);
  }
}

export async function updateUserSettings(req, res, next) {
  try {
    const userId = req.user?._id || req.user?.id;
    if (!userId) {
      return res.status(401).json({ success: false, message: 'Authentication required' });
    }

    const { name, companyName, notificationPreferences, currentPassword, newPassword } = req.body;
    const mode = getDbMode();

    if (mode === 'in-memory-demo') {
      const user = inMemoryStore.users?.find(u => String(u._id) === String(userId) || String(u.id) === String(userId));
      if (!user) return res.status(404).json({ success: false, message: 'User not found' });

      if (name && typeof name === 'string' && name.trim()) user.name = name.trim();
      if (companyName !== undefined && typeof companyName === 'string') user.companyName = companyName.trim();

      if (!user.settings) user.settings = {};
      if (notificationPreferences && typeof notificationPreferences === 'object') {
        user.settings.notificationPreferences = {
          ...user.settings.notificationPreferences,
          ...notificationPreferences
        };
      }

      if (currentPassword && newPassword) {
        const bcrypt = (await import('bcryptjs')).default;
        const isMatch = bcrypt.compareSync(currentPassword, user.password);
        if (!isMatch) {
          return res.status(400).json({ success: false, message: 'Current password is incorrect.' });
        }
        if (typeof newPassword !== 'string' || newPassword.length < 8) {
          return res.status(400).json({ success: false, message: 'New password must be at least 8 characters long.' });
        }
        user.password = bcrypt.hashSync(newPassword, 10);
        user.tokenVersion = (user.tokenVersion || 0) + 1;
      }

      return res.json({
        success: true,
        message: 'Settings updated successfully.',
        settings: {
          name: user.name,
          email: user.email,
          role: user.role,
          companyName: user.companyName,
          notificationPreferences: user.settings.notificationPreferences
        }
      });
    }

    const user = await User.findById(userId);
    if (!user) {
      return res.status(404).json({ success: false, message: 'User not found' });
    }

    const previousValue = {
      name: user.name,
      companyName: user.companyName,
      notificationPreferences: user.settings?.notificationPreferences
    };

    if (name && typeof name === 'string' && name.trim()) {
      user.name = name.trim();
    }
    if (companyName !== undefined && typeof companyName === 'string') {
      user.companyName = companyName.trim();
    }

    if (!user.settings) {
      user.settings = { notificationPreferences: {} };
    }
    if (notificationPreferences && typeof notificationPreferences === 'object') {
      user.settings.notificationPreferences = {
        ...(user.settings.notificationPreferences || {}),
        ...notificationPreferences
      };
      user.markModified('settings');
    }

    // Password change
    let passwordChanged = false;
    if (currentPassword && newPassword) {
      const isMatch = await user.comparePassword(currentPassword);
      if (!isMatch) {
        return res.status(400).json({ success: false, message: 'Current password is incorrect.' });
      }
      if (typeof newPassword !== 'string' || newPassword.length < 8) {
        return res.status(400).json({ success: false, message: 'New password must be at least 8 characters long.' });
      }
      user.password = newPassword; // Will be hashed by pre-save hook
      user.tokenVersion = (user.tokenVersion || 0) + 1;
      passwordChanged = true;
    }

    await user.save();

    const newValue = {
      name: user.name,
      companyName: user.companyName,
      notificationPreferences: user.settings.notificationPreferences,
      passwordChanged
    };

    await recordAudit(req, {
      action: 'USER_SETTINGS_UPDATED',
      targetType: 'User',
      targetId: String(user._id),
      outcome: 'SUCCESS',
      previousValue,
      newValue,
      metadata: { email: user.email, role: user.role, passwordChanged }
    });

    res.json({
      success: true,
      message: 'Settings updated successfully.',
      settings: {
        name: user.name,
        email: user.email,
        role: user.role,
        companyName: user.companyName,
        notificationPreferences: user.settings.notificationPreferences
      }
    });
  } catch (error) {
    next(error);
  }
}
