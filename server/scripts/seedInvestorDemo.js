import 'dotenv/config';
import mongoose from 'mongoose';
import bcrypt from 'bcryptjs';
import path from 'path';
import { fileURLToPath } from 'url';
import dotenv from 'dotenv';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
dotenv.config({ path: path.resolve(__dirname, '../.env') });
dotenv.config();

import { User } from '../src/models/User.js';
import { Company } from '../src/models/Company.js';
import { Candidate } from '../src/models/Candidate.js';
import { Job } from '../src/models/Job.js';
import { Application } from '../src/models/Application.js';
import { Interview } from '../src/models/Interview.js';
import { SupportTicket } from '../src/models/SupportTicket.js';
import { sanitizeError } from '../src/config/db.js';

async function seedInvestorDemo() {
  const rawUri = process.env.MONGODB_URI;
  if (!rawUri) {
    console.error('[Investor Demo] MONGODB_URI is required.');
    process.exit(1);
  }

  // Force QA database
  const targetDb = process.env.MONGODB_DB_NAME || 'hirevoxa_qa';

  // Strict Production Safety Gate
  if (targetDb === 'hirevoxa') {
    console.error('CRITICAL ERROR: Demoseeding is NEVER permitted on production database "hirevoxa".');
    process.exit(1);
  }

  console.log(`[Investor Demo] Connecting to database: ${targetDb}...`);

  try {
    await mongoose.connect(rawUri, {
      dbName: targetDb
    });

    const activeDb = mongoose.connection.name;
    if (activeDb === 'hirevoxa') {
      console.error('CRITICAL ERROR: Active connection is to production database. Aborting immediately.');
      await mongoose.disconnect();
      process.exit(1);
    }

    console.log(`[Investor Demo] Connected successfully to isolated database: ${activeDb}`);

    // Step 1: Remove existing demo records
    console.log('[Investor Demo] Cleaning previous demo records (isDemoRecord: true)...');
    await Promise.all([
      User.deleteMany({ isDemoRecord: true }),
      Company.deleteMany({ isDemoRecord: true }),
      Candidate.deleteMany({ isDemoRecord: true }),
      Job.deleteMany({ isDemoRecord: true }),
      Application.deleteMany({ isDemoRecord: true }),
      Interview.deleteMany({ isDemoRecord: true }),
      SupportTicket.deleteMany({ isDemoRecord: true })
    ]);

    const defaultHashedPassword = await bcrypt.hash('DemoInvestor2026!', 10);

    // Step 2: Seed Companies & Employers
    console.log('[Investor Demo] Seeding flagship tech employers...');

    const apexUserId = new mongoose.Types.ObjectId();
    const starlightUserId = new mongoose.Types.ObjectId();
    const quantumUserId = new mongoose.Types.ObjectId();
    const hyperscaleUserId = new mongoose.Types.ObjectId();

    const companiesData = [
      {
        name: 'Apex Cloud Systems',
        tenantKey: 'apex-cloud-demo',
        ownerId: String(apexUserId),
        industry: 'Cloud Infrastructure & Kubernetes',
        location: 'San Francisco, CA & Bogotá, Colombia',
        size: '250-500 employees',
        website: 'https://apexcloud.example.io',
        description: 'Next-generation cloud orchestrator powering low-latency edge computing across North and South America.',
        verificationStatus: 'verified',
        isDemoRecord: true
      },
      {
        name: 'Starlight AI',
        tenantKey: 'starlight-ai-demo',
        ownerId: String(starlightUserId),
        industry: 'Generative AI & LLM Systems',
        location: 'New York, NY & Medellín, Colombia',
        size: '50-100 employees',
        website: 'https://starlight.example.ai',
        description: 'Enterprise generative AI platform fine-tuning open foundational models for high-throughput compliance workloads.',
        verificationStatus: 'verified',
        isDemoRecord: true
      },
      {
        name: 'QuantumSec Technologies',
        tenantKey: 'quantumsec-demo',
        ownerId: String(quantumUserId),
        industry: 'Zero-Trust Cybersecurity & Cryptography',
        location: 'Austin, TX & Buenos Aires, Argentina',
        size: '100-250 employees',
        website: 'https://quantumsec.example.com',
        description: 'Pioneering identity orchestration and post-quantum cryptographic protection for distributed multinational teams.',
        verificationStatus: 'verified',
        isDemoRecord: true
      },
      {
        name: 'HyperScale Media',
        tenantKey: 'hyperscale-media-demo',
        ownerId: String(hyperscaleUserId),
        industry: 'Real-Time Streaming & WebRTC',
        location: 'Los Angeles, CA & São Paulo, Brazil',
        size: '500-1000 employees',
        website: 'https://hyperscalemedia.example.net',
        description: 'Global interactive live video network delivering ultra-low-latency real-time video streaming to 50M+ DAU.',
        verificationStatus: 'verified',
        isDemoRecord: true
      }
    ];

    const companies = await Company.insertMany(companiesData);
    const [apexCompany, starlightCompany, quantumCompany, hyperscaleCompany] = companies;

    // Step 3: Seed Employer Users
    const employerUsers = await User.insertMany([
      {
        _id: apexUserId,
        name: 'Marcus Vance',
        email: 'marcus.vance@apexcloud.demo',
        password: defaultHashedPassword,
        role: 'company',
        companyId: String(apexCompany._id),
        companyName: apexCompany.name,
        status: 'active',
        isDemoRecord: true
      },
      {
        _id: starlightUserId,
        name: 'Dr. Aris Thorne',
        email: 'aris.thorne@starlight.demo',
        password: defaultHashedPassword,
        role: 'company',
        companyId: String(starlightCompany._id),
        companyName: starlightCompany.name,
        status: 'active',
        isDemoRecord: true
      }
    ]);

    // Step 4: Seed Elite Candidates
    console.log('[Investor Demo] Seeding pre-vetted Latin American engineering talent...');
    const candidatesData = [
      {
        name: 'Elena Rostova',
        title: 'Senior Distributed Systems Architect (Go / K8s)',
        country: 'Colombia',
        city: 'Medellín',
        timeZone: 'UTC-5 (EST / COT)',
        yearsOfExperience: 8,
        seniority: 'Lead / Staff',
        englishProficiency: 'Fluent (C1)',
        availability: 'Immediate',
        employmentPreference: 'Full-Time',
        compensationExpectation: '$120,000 - $140,000 USD / yr',
        skills: ['Go', 'Kubernetes', 'gRPC', 'Distributed Systems', 'PostgreSQL', 'Docker'],
        headline: 'Staff Go & Cloud-Native Architect | Ex-Rappi & MercadoLibre Core Infra',
        summary: '8+ years designing high-throughput concurrent distributed services, Raft consensus engines, and Kubernetes operators with 99.999% uptime.',
        verificationStatus: 'Verified',
        profileVisibility: 'Active',
        rating: 4.95,
        completedProjects: 14,
        onboardingCompleted: true,
        isDemoRecord: true
      },
      {
        name: 'Mateo Morales',
        title: 'Principal Frontend Architect (React / Next.js / TypeScript)',
        country: 'Argentina',
        city: 'Buenos Aires',
        timeZone: 'UTC-3 (ART)',
        yearsOfExperience: 9,
        seniority: 'Principal / Architect',
        englishProficiency: 'Native',
        availability: '2 Weeks',
        employmentPreference: 'Full-Time',
        compensationExpectation: '$130,000 - $150,000 USD / yr',
        skills: ['React', 'Next.js', 'TypeScript', 'TailwindCSS', 'GraphQL', 'WebRTC'],
        headline: 'Frontend System Architect | Micro-Frontends & Design Systems Lead',
        summary: 'Specialist in high-performance web applications, sub-second Core Web Vitals, accessible component design systems, and WebGL visualizations.',
        verificationStatus: 'Verified',
        profileVisibility: 'Active',
        rating: 4.98,
        completedProjects: 22,
        onboardingCompleted: true,
        isDemoRecord: true
      },
      {
        name: 'Sofia Valenzuela',
        title: 'Staff Machine Learning & MLOps Engineer',
        country: 'Colombia',
        city: 'Bogotá',
        timeZone: 'UTC-5 (EST / COT)',
        yearsOfExperience: 7,
        seniority: 'Lead / Staff',
        englishProficiency: 'Fluent (C2)',
        availability: 'Immediate',
        employmentPreference: 'Full-Time',
        compensationExpectation: '$125,000 - $145,000 USD / yr',
        skills: ['Python', 'PyTorch', 'FastAPI', 'MLOps', 'vLLM', 'AWS SageMaker'],
        headline: 'AI Systems & LLM Fine-Tuning Lead | Scaled inference to 20,000 QPS',
        summary: 'Designs distributed model inference clusters, quantization pipelines, and Retrieval Augmented Generation (RAG) frameworks for enterprise AI.',
        verificationStatus: 'Verified',
        profileVisibility: 'Active',
        rating: 4.92,
        completedProjects: 11,
        onboardingCompleted: true,
        isDemoRecord: true
      },
      {
        name: 'Lucas Silva',
        title: 'Senior Cloud Security & DevSecOps Engineer',
        country: 'Brazil',
        city: 'São Paulo',
        timeZone: 'UTC-3 (BRT)',
        yearsOfExperience: 6,
        seniority: 'Senior',
        englishProficiency: 'Professional (B2)',
        availability: '1 Month',
        employmentPreference: 'Full-Time',
        compensationExpectation: '$110,000 - $130,000 USD / yr',
        skills: ['AWS', 'Terraform', 'Vault', 'Zero-Trust', 'Kubernetes', 'CI/CD'],
        headline: 'Cloud Infrastructure Security & Policy-as-Code Specialist',
        summary: 'Automates zero-trust perimeter defense, SOC2 compliance guardrails, and cryptographic secret rotation using HashiCorp Vault and Terraform.',
        verificationStatus: 'Verified',
        profileVisibility: 'Active',
        rating: 4.88,
        completedProjects: 9,
        onboardingCompleted: true,
        isDemoRecord: true
      },
      {
        name: 'Camila Reyes',
        title: 'Senior Full-Stack TypeScript Engineer',
        country: 'Chile',
        city: 'Santiago',
        timeZone: 'UTC-3 (CLT)',
        yearsOfExperience: 5,
        seniority: 'Senior',
        englishProficiency: 'Fluent (C1)',
        availability: 'Immediate',
        employmentPreference: 'Full-Time',
        compensationExpectation: '$95,000 - $115,000 USD / yr',
        skills: ['TypeScript', 'Node.js', 'React', 'PostgreSQL', 'Prisma', 'Redis'],
        headline: 'End-to-End Product Engineer | Rapid MVP to Enterprise Scale',
        summary: 'Passionate about type-safe architecture, developer ergonomics, and seamless UI/UX workflows from backend database to polished customer client.',
        verificationStatus: 'Verified',
        profileVisibility: 'Active',
        rating: 4.85,
        completedProjects: 16,
        onboardingCompleted: true,
        isDemoRecord: true
      }
    ];

    const candidates = await Candidate.insertMany(candidatesData);

    // Step 5: Seed Active High-Paying Jobs
    console.log('[Investor Demo] Seeding verified tech job postings...');
    const jobsData = [
      {
        companyId: String(apexCompany._id),
        postedBy: String(employerUsers[0]._id),
        title: 'Staff Distributed Systems Engineer (Go / Kubernetes)',
        description: 'Apex Cloud Systems is building next-generation multi-region distributed storage and orchestration engines. You will lead architecture for our stateful Kubernetes operators and Raft consensus clusters across the Americas.',
        department: 'Core Infrastructure',
        seniority: 'Lead / Staff',
        workArrangement: 'Remote (Latin America)',
        timezone: 'UTC-5 to UTC-3',
        requiredSkills: ['Go', 'Kubernetes', 'Distributed Systems', 'gRPC'],
        minimumExperience: 7,
        employmentType: 'Full-Time',
        budgetRange: '$120,000 - $145,000 USD / yr',
        minSalary: 120000,
        maxSalary: 145000,
        salaryCurrency: 'USD',
        salaryPeriod: 'year',
        timeZoneOverlapRequirements: 'Minimum 5 hours overlap with US Pacific and Eastern timezones.',
        status: 'Open',
        moderationStatus: 'approved',
        isDemoRecord: true
      },
      {
        companyId: String(starlightCompany._id),
        postedBy: String(employerUsers[1]._id),
        title: 'Senior Full-Stack AI Engineer (React / Python / FastAPI)',
        description: 'Join Starlight AI to build enterprise generative agent workflows. You will design full-stack interfaces and scalable backend inference microservices powering real-time human-in-the-loop AI interactions.',
        department: 'AI Applications',
        seniority: 'Senior',
        workArrangement: 'Remote (Latin America)',
        timezone: 'UTC-5 to UTC-3',
        requiredSkills: ['Python', 'React', 'FastAPI', 'PyTorch', 'TypeScript'],
        minimumExperience: 5,
        employmentType: 'Full-Time',
        budgetRange: '$110,000 - $135,000 USD / yr',
        minSalary: 110000,
        maxSalary: 135000,
        salaryCurrency: 'USD',
        salaryPeriod: 'year',
        timeZoneOverlapRequirements: 'Full US Eastern (EST) timezone alignment.',
        status: 'Open',
        moderationStatus: 'approved',
        isDemoRecord: true
      },
      {
        companyId: String(quantumCompany._id),
        postedBy: String(employerUsers[0]._id),
        title: 'Lead DevSecOps Engineer (AWS / Terraform / Zero-Trust)',
        description: 'QuantumSec is expanding zero-trust cryptography platforms. You will establish automated infrastructure pipelines, container hardening policies, and multi-cloud secret governance across production environments.',
        department: 'Security & Operations',
        seniority: 'Lead / Staff',
        workArrangement: 'Remote (Latin America)',
        timezone: 'UTC-5 to UTC-3',
        requiredSkills: ['AWS', 'Terraform', 'Vault', 'Kubernetes', 'Zero-Trust'],
        minimumExperience: 6,
        employmentType: 'Full-Time',
        budgetRange: '$115,000 - $140,000 USD / yr',
        minSalary: 115000,
        maxSalary: 140000,
        salaryCurrency: 'USD',
        salaryPeriod: 'year',
        timeZoneOverlapRequirements: 'Minimum 4 hours US Central / Eastern overlap.',
        status: 'Open',
        moderationStatus: 'approved',
        isDemoRecord: true
      },
      {
        companyId: String(hyperscaleCompany._id),
        postedBy: String(employerUsers[1]._id),
        title: 'Principal Frontend Architect (Next.js / TypeScript / WebRTC)',
        description: 'HyperScale Media is revolutionizing real-time interactive streaming. You will architect low-latency video player interfaces, WebRTC client pipelines, and high-frequency WebSocket state synchronization.',
        department: 'Streaming Web Platform',
        seniority: 'Principal / Architect',
        workArrangement: 'Remote (Latin America)',
        timezone: 'UTC-5 to UTC-3',
        requiredSkills: ['React', 'Next.js', 'TypeScript', 'WebRTC', 'TailwindCSS'],
        minimumExperience: 8,
        employmentType: 'Full-Time',
        budgetRange: '$130,000 - $155,000 USD / yr',
        minSalary: 130000,
        maxSalary: 155000,
        salaryCurrency: 'USD',
        salaryPeriod: 'year',
        timeZoneOverlapRequirements: 'Pacific / Eastern operational window.',
        status: 'Open',
        moderationStatus: 'approved',
        isDemoRecord: true
      }
    ];

    const jobs = await Job.insertMany(jobsData);

    // Step 6: Seed Applications
    console.log('[Investor Demo] Seeding candidate applications across pipeline stages...');
    const applicationsData = [
      {
        candidateUserId: 'cand_elena_demo',
        candidateId: String(candidates[0]._id),
        jobId: String(jobs[0]._id),
        companyId: String(apexCompany._id),
        jobSnapshot: {
          title: jobs[0].title,
          employmentType: jobs[0].employmentType,
          minimumExperience: jobs[0].minimumExperience
        },
        status: 'Interview',
        coverNote: 'I have 8+ years building high-throughput distributed systems in Go and have built multiple production Kubernetes operators with Raft consensus.',
        submittedAt: new Date(Date.now() - 5 * 86400000),
        isDemoRecord: true
      },
      {
        candidateUserId: 'cand_mateo_demo',
        candidateId: String(candidates[1]._id),
        jobId: String(jobs[3]._id),
        companyId: String(hyperscaleCompany._id),
        jobSnapshot: {
          title: jobs[3].title,
          employmentType: jobs[3].employmentType,
          minimumExperience: jobs[3].minimumExperience
        },
        status: 'Offered',
        coverNote: 'Excited about the WebRTC low-latency streaming challenges at HyperScale Media. My previous work reduced player startup latency by 45%.',
        submittedAt: new Date(Date.now() - 10 * 86400000),
        isDemoRecord: true
      },
      {
        candidateUserId: 'cand_sofia_demo',
        candidateId: String(candidates[2]._id),
        jobId: String(jobs[1]._id),
        companyId: String(starlightCompany._id),
        jobSnapshot: {
          title: jobs[1].title,
          employmentType: jobs[1].employmentType,
          minimumExperience: jobs[1].minimumExperience
        },
        status: 'Shortlisted',
        coverNote: 'I specialize in full-stack AI orchestration and scalable vLLM inference microservices.',
        submittedAt: new Date(Date.now() - 3 * 86400000),
        isDemoRecord: true
      },
      {
        candidateUserId: 'cand_lucas_demo',
        candidateId: String(candidates[3]._id),
        jobId: String(jobs[2]._id),
        companyId: String(quantumCompany._id),
        jobSnapshot: {
          title: jobs[2].title,
          employmentType: jobs[2].employmentType,
          minimumExperience: jobs[2].minimumExperience
        },
        status: 'Under Review',
        coverNote: 'Extensive hands-on expertise building Zero-Trust AWS infrastructure pipelines with HashiCorp Vault.',
        submittedAt: new Date(Date.now() - 2 * 86400000),
        isDemoRecord: true
      }
    ];

    const applications = await Application.insertMany(applicationsData);

    // Step 7: Seed Scheduled Interviews
    console.log('[Investor Demo] Seeding active technical interviews...');
    const interviewsData = [
      {
        applicationId: String(applications[0]._id),
        jobId: String(jobs[0]._id),
        companyId: String(apexCompany._id),
        createdBy: String(employerUsers[0]._id),
        candidateId: String(candidates[0]._id),
        candidateName: candidates[0].name,
        jobTitle: jobs[0].title,
        interviewType: 'Technical Screen',
        proposedDate: new Date(Date.now() + 2 * 86400000), // In 2 days
        timeZone: 'EST',
        meetingLink: 'https://meet.google.com/gnx-apex-tech',
        notes: 'Round 2: Distributed consensus algorithms, Raft protocol deep-dive, and concurrent Go benchmarking.',
        interviewerName: 'Marcus Vance (VP of Engineering)',
        status: 'Confirmed',
        candidateResponse: 'Accepted',
        candidateResponseNotes: 'Looking forward to the technical discussion.',
        isDemoRecord: true
      },
      {
        applicationId: String(applications[1]._id),
        jobId: String(jobs[1]._id),
        companyId: String(starlightCompany._id),
        createdBy: String(employerUsers[1]._id),
        candidateId: String(candidates[2]._id),
        candidateName: candidates[2].name,
        jobTitle: jobs[1].title,
        interviewType: 'System Architecture',
        proposedDate: new Date(Date.now() + 4 * 86400000), // In 4 days
        timeZone: 'EST',
        meetingLink: 'https://meet.google.com/gnx-starlight-ai',
        notes: 'Discussion of LLM agent architectures and latency optimization under high concurrency.',
        interviewerName: 'Dr. Aris Thorne (CTO)',
        status: 'Confirmed',
        candidateResponse: 'Accepted',
        candidateResponseNotes: 'Confirmed for Thursday.',
        isDemoRecord: true
      }
    ];

    await Interview.insertMany(interviewsData);

    // Step 8: Seed Support Tickets
    console.log('[Investor Demo] Seeding resolved & active support tickets...');
    const supportTicketsData = [
      {
        ticketNumber: 'GN-481902',
        userId: String(employerUsers[0]._id),
        userEmail: employerUsers[0].email,
        userName: employerUsers[0].name,
        userRole: 'company',
        companyId: String(apexCompany._id),
        subject: 'Custom invoice billing details for annual enterprise seat',
        description: 'We need our corporate tax registration number added to the monthly billing statement for Latin America payroll processing.',
        category: 'Billing Inquiry',
        priority: 'medium',
        status: 'resolved',
        resolutionSummary: 'Updated Apex Cloud Systems tax ID and reissued consolidated tax-compliant PDF statement.',
        resolvedAt: new Date(Date.now() - 1 * 86400000),
        responses: [
          {
            authorId: 'admin_sys',
            authorName: 'GitNexus Support Lead',
            authorRole: 'Support Specialist',
            message: 'Your corporate tax number has been added to the master billing account. All upcoming invoices will reflect this automatically.'
          }
        ],
        isDemoRecord: true
      },
      {
        ticketNumber: 'GN-592817',
        userId: 'cand_elena_demo',
        userEmail: 'elena.rostova@gitnexus.demo',
        userName: 'Elena Rostova',
        userRole: 'candidate',
        subject: 'Inquiry regarding dual-currency international wire options',
        description: 'Does the employer payroll bridge support direct USD wires to Bancolombia multi-currency accounts?',
        category: 'Technical Issue',
        priority: 'low',
        status: 'open',
        responses: [
          {
            authorId: 'admin_ops',
            authorName: 'GitNexus Operations',
            authorRole: 'Operations Admin',
            message: 'Yes! GitNexus supports direct USD cross-border ACH and SWIFT wires directly into Colombian and Argentine multi-currency accounts with zero conversion penalty.'
          }
        ],
        isDemoRecord: true
      }
    ];

    await SupportTicket.insertMany(supportTicketsData);

    console.log('\n======================================================');
    console.log('  GITNEXUS INVESTOR DEMO SEEDING COMPLETED');
    console.log('======================================================');
    console.log(`- Database: ${activeDb}`);
    console.log(`- Companies Seeded:        ${companies.length}`);
    console.log(`- Employer Users Seeded:   ${employerUsers.length}`);
    console.log(`- Elite Candidates Seeded: ${candidates.length}`);
    console.log(`- Verified Jobs Seeded:    ${jobs.length}`);
    console.log(`- Applications Seeded:     ${applications.length}`);
    console.log(`- Interviews Seeded:       ${interviewsData.length}`);
    console.log(`- Support Tickets Seeded:  ${supportTicketsData.length}`);
    console.log('======================================================\n');

    await mongoose.disconnect();
    process.exit(0);
  } catch (err) {
    console.error('[Investor Demo] Seeding failed:', sanitizeError(err));
    process.exit(1);
  }
}

seedInvestorDemo();
