import { getDbMode } from '../config/db.js';
import { SupportTicket } from '../models/SupportTicket.js';
import { inMemoryStore } from '../services/inMemoryStore.js';
import { recordAudit } from './adminController.js';

export async function createTicket(req, res, next) {
  try {
    const userId = req.user?._id || req.user?.id;
    const { subject, description, category = 'Other', priority = 'medium' } = req.body;

    if (!subject || !subject.trim()) {
      return res.status(400).json({ success: false, message: 'Ticket subject is required.' });
    }
    if (!description || !description.trim()) {
      return res.status(400).json({ success: false, message: 'Ticket description is required.' });
    }

    const ticketNumber = `GN-${Math.floor(100000 + Math.random() * 900000)}`;
    const mode = getDbMode();

    const payload = {
      ticketNumber,
      userId: String(userId),
      userEmail: req.user.email,
      userName: req.user.name || 'User',
      userRole: req.user.role,
      companyId: req.user.companyId || (req.user.role === 'company' ? String(userId) : ''),
      subject: subject.trim(),
      description: description.trim(),
      category,
      priority,
      status: 'open',
      internalNotes: [],
      responses: []
    };

    let ticket = null;
    if (mode === 'in-memory-demo') {
      ticket = await inMemoryStore.createSupportTicket(payload);
    } else {
      ticket = await SupportTicket.create(payload);
    }

    await recordAudit(req, {
      action: 'SUPPORT_TICKET_CREATED',
      targetType: 'SupportTicket',
      targetId: String(ticket._id),
      outcome: 'SUCCESS',
      metadata: { ticketNumber, category, priority }
    });

    const safeTicket = ticket.toObject ? ticket.toObject() : { ...ticket };
    delete safeTicket.internalNotes;

    res.status(201).json({
      success: true,
      message: 'Support ticket submitted successfully.',
      ticket: safeTicket
    });
  } catch (error) {
    next(error);
  }
}

export async function getMyTickets(req, res, next) {
  try {
    const userId = String(req.user?._id || req.user?.id);
    const mode = getDbMode();

    if (mode === 'in-memory-demo') {
      const tickets = (inMemoryStore.supportTickets || [])
        .filter(t => String(t.userId) === userId)
        .map(({ internalNotes, ...safe }) => safe);
      return res.json({ success: true, count: tickets.length, data: tickets });
    }

    const tickets = await SupportTicket.find({ userId })
      .select('-internalNotes')
      .sort({ createdAt: -1 });

    res.json({
      success: true,
      count: tickets.length,
      data: tickets
    });
  } catch (error) {
    next(error);
  }
}

export async function getTicketById(req, res, next) {
  try {
    const { id } = req.params;
    const userId = String(req.user?._id || req.user?.id);
    const isAdmin = req.user?.role === 'admin';
    const mode = getDbMode();

    let ticket = null;
    if (mode === 'in-memory-demo') {
      ticket = inMemoryStore.supportTickets?.find(t => String(t._id) === String(id) || String(t.id) === String(id));
    } else {
      ticket = await SupportTicket.findById(id);
    }

    if (!ticket) {
      return res.status(404).json({ success: false, message: 'Support ticket not found.' });
    }

    if (String(ticket.userId) !== userId && !isAdmin) {
      return res.status(403).json({ success: false, message: 'Access denied: You cannot view this ticket.' });
    }

    const safeTicket = ticket.toObject ? ticket.toObject() : { ...ticket };
    if (!isAdmin) {
      delete safeTicket.internalNotes;
    }

    res.json({
      success: true,
      ticket: safeTicket
    });
  } catch (error) {
    next(error);
  }
}
