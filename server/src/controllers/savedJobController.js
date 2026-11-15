import mongoose from 'mongoose';
import { getDbMode } from '../config/db.js';
import { SavedJob } from '../models/SavedJob.js';
import { Job } from '../models/Job.js';
import { inMemoryStore } from '../services/inMemoryStore.js';

export async function saveJob(req, res, next) {
  try {
    const candidateId = req.user?._id || req.user?.id;
    const { jobId } = req.params;

    if (!jobId || !mongoose.Types.ObjectId.isValid(jobId)) {
      return res.status(400).json({ success: false, message: 'Valid Job ID is required.' });
    }

    const mode = getDbMode();

    if (mode === 'in-memory-demo') {
      const job = inMemoryStore.jobs?.find(j => String(j._id) === String(jobId) || String(j.id) === String(jobId));
      if (!job) {
        return res.status(404).json({ success: false, message: 'Job not found.' });
      }
      const existing = (inMemoryStore.savedJobs || []).find(
        s => String(s.candidateId) === String(candidateId) && (String(s.jobId) === String(jobId) || String(s.jobId?._id) === String(jobId))
      );
      if (existing) {
        return res.json({ success: true, message: 'Job already saved.', savedJob: existing });
      }
      const saved = {
        _id: new mongoose.Types.ObjectId().toString(),
        candidateId: String(candidateId),
        jobId: job,
        createdAt: new Date()
      };
      if (!inMemoryStore.savedJobs) inMemoryStore.savedJobs = [];
      inMemoryStore.savedJobs.push(saved);
      return res.status(201).json({ success: true, message: 'Job saved successfully.', savedJob: saved });
    }

    const job = await Job.findById(jobId);
    if (!job) {
      return res.status(404).json({ success: false, message: 'Job not found.' });
    }

    let saved = await SavedJob.findOne({ candidateId: String(candidateId), jobId });
    if (saved) {
      return res.json({ success: true, message: 'Job already saved.', savedJob: saved });
    }

    saved = await SavedJob.create({
      candidateId: String(candidateId),
      jobId
    });

    res.status(201).json({
      success: true,
      message: 'Job saved successfully.',
      savedJob: saved
    });
  } catch (error) {
    next(error);
  }
}

export async function removeSavedJob(req, res, next) {
  try {
    const candidateId = req.user?._id || req.user?.id;
    const { jobId } = req.params;

    if (!jobId || !mongoose.Types.ObjectId.isValid(jobId)) {
      return res.status(400).json({ success: false, message: 'Valid Job ID is required.' });
    }

    const mode = getDbMode();

    if (mode === 'in-memory-demo') {
      if (!inMemoryStore.savedJobs) inMemoryStore.savedJobs = [];
      const index = inMemoryStore.savedJobs.findIndex(
        s => String(s.candidateId) === String(candidateId) && (String(s.jobId) === String(jobId) || String(s.jobId?._id) === String(jobId))
      );
      if (index !== -1) {
        inMemoryStore.savedJobs.splice(index, 1);
      }
      return res.json({ success: true, message: 'Job removed from saved jobs.' });
    }

    await SavedJob.findOneAndDelete({
      candidateId: String(candidateId),
      jobId
    });

    res.json({
      success: true,
      message: 'Job removed from saved jobs.'
    });
  } catch (error) {
    next(error);
  }
}

export async function getSavedJobs(req, res, next) {
  try {
    const candidateId = req.user?._id || req.user?.id;
    const mode = getDbMode();

    if (mode === 'in-memory-demo') {
      const saved = (inMemoryStore.savedJobs || []).filter(
        s => String(s.candidateId) === String(candidateId)
      );
      return res.json({
        success: true,
        count: saved.length,
        data: saved
      });
    }

    const savedRecords = await SavedJob.find({ candidateId: String(candidateId) })
      .populate('jobId')
      .sort({ createdAt: -1 });

    // Filter out jobs that no longer exist
    const validSaved = savedRecords.filter(record => record.jobId != null);

    res.json({
      success: true,
      count: validSaved.length,
      data: validSaved
    });
  } catch (error) {
    next(error);
  }
}
