/**
 * Development seed: TWO fictional companies so tenant isolation can be tested from day one.
 * No real people, emails or passwords. Sign-in accounts are created in Phase 3 (Better Auth
 * hashes passwords — never insert password hashes by hand).
 *
 * Run: npm run db:seed   (safe to re-run: it wipes and recreates the two demo companies)
 */
import { allToAll, DEFAULT_STATUSES, initialRanks } from '@waymark/core';
import { getPrisma, scoped } from '@waymark/db';
import { config } from 'dotenv';

config({ path: '.env.local', quiet: true });
const prisma = getPrisma();

const DEMO_SLUGS = ['lanka-trails', 'ceylon-build'];

async function createCompany(opts: {
  name: string;
  slug: string;
  people: Array<{ name: string; email: string; role: 'owner' | 'admin' | 'member' | 'viewer' }>;
  project: {
    key: string;
    name: string;
    issues: Array<{
      title: string;
      type: 'story' | 'task' | 'bug';
      status: number;
      points: number | null;
    }>;
  };
}) {
  const org = await prisma.organization.create({ data: { name: opts.name, slug: opts.slug } });

  const users = [];
  for (const p of opts.people) {
    const user = await prisma.user.upsert({
      where: { email: p.email },
      update: {},
      create: { name: p.name, email: p.email, emailVerified: true },
    });
    await prisma.member.create({ data: { organizationId: org.id, userId: user.id, role: p.role } });
    users.push(user);
  }
  const owner = users[0]!;

  const project = await prisma.project.create({
    data: { organizationId: org.id, key: opts.project.key, name: opts.project.name },
  });
  await prisma.projectMember.createMany({
    data: users.map((u, i) => ({
      organizationId: org.id,
      projectId: project.id,
      userId: u.id,
      role: i === 0 ? 'lead' : 'member',
    })),
  });

  const workflow = await prisma.workflow.create({
    data: { organizationId: org.id, projectId: project.id, name: 'Default workflow' },
  });
  const statuses = [];
  for (const s of DEFAULT_STATUSES) {
    statuses.push(
      await prisma.workflowStatus.create({
        data: { organizationId: org.id, workflowId: workflow.id, ...s },
      }),
    );
  }
  await prisma.workflowTransition.createMany({
    data: allToAll(statuses.map((s) => s.id)).map((t) => ({
      organizationId: org.id,
      workflowId: workflow.id,
      ...t,
    })),
  });

  const sprint = await prisma.sprint.create({
    data: {
      organizationId: org.id,
      projectId: project.id,
      name: 'Sprint 1',
      goal: 'First release of the core flow',
      state: 'active',
      startDate: new Date(),
      endDate: new Date(Date.now() + 13 * 86_400_000),
    },
  });

  const ranks = initialRanks(opts.project.issues.length);
  let n = 1;
  for (const [i, it] of opts.project.issues.entries()) {
    await prisma.issue.create({
      data: {
        organizationId: org.id,
        projectId: project.id,
        number: n++,
        title: it.title,
        type: it.type,
        statusId: statuses[it.status]!.id,
        storyPoints: it.points,
        rank: ranks[i]!,
        reporterId: owner.id,
        assigneeId: users[(i % (users.length - 1)) + 1]?.id ?? owner.id,
        sprintId: i < 4 ? sprint.id : null,
      },
    });
  }
  await prisma.project.update({
    where: scoped(org.id, { id: project.id }),
    data: { nextIssueNumber: n },
  });

  // Project chat is created together with the project (Phase 9 does this in the same transaction).
  const channel = await prisma.chatChannel.create({
    data: { organizationId: org.id, projectId: project.id },
  });
  await prisma.chatMember.createMany({
    data: users.map((u) => ({ organizationId: org.id, channelId: channel.id, userId: u.id })),
  });
  await prisma.chatMessage.create({
    data: {
      organizationId: org.id,
      channelId: channel.id,
      senderId: null,
      body: `Project ${opts.project.key} created`,
    },
  });
  await prisma.chatMessage.create({
    data: {
      organizationId: org.id,
      channelId: channel.id,
      senderId: owner.id,
      body: `Welcome to ${opts.project.name}! Let's plan ${opts.project.key}-1 this week.`,
    },
  });

  // Mail settings intentionally NOT seeded: the owner adds them (or skips) in onboarding.
  return org;
}

async function main() {
  await prisma.organization.deleteMany({ where: { slug: { in: DEMO_SLUGS } } });

  await createCompany({
    name: 'Lanka Trails Ltd',
    slug: 'lanka-trails',
    people: [
      { name: 'Kamal Silva', email: 'kamal@lankatrails.example', role: 'owner' },
      { name: 'Nimal Perera', email: 'nimal@lankatrails.example', role: 'admin' },
      { name: 'Sara Fernando', email: 'sara@lankatrails.example', role: 'member' },
      { name: 'Ravi Kumar', email: 'ravi@lankatrails.example', role: 'viewer' },
    ],
    project: {
      key: 'LTW',
      name: 'Lanka Trails Website',
      issues: [
        { title: 'Homepage hero redesign', type: 'story', status: 1, points: 5 },
        { title: 'Booking form validation', type: 'task', status: 2, points: 3 },
        { title: 'Tour detail page layout', type: 'story', status: 0, points: 8 },
        { title: 'Fix broken gallery on mobile', type: 'bug', status: 3, points: 2 },
        { title: 'Add Sinhala and Tamil language switch', type: 'story', status: 0, points: null },
      ],
    },
  });

  await createCompany({
    name: 'Ceylon Build Co',
    slug: 'ceylon-build',
    people: [
      { name: 'Dilani Jayasuriya', email: 'dilani@ceylonbuild.example', role: 'owner' },
      { name: 'Ashan Wickrama', email: 'ashan@ceylonbuild.example', role: 'member' },
    ],
    project: {
      key: 'CBS',
      name: 'Site Operations',
      issues: [
        { title: 'Supplier onboarding checklist', type: 'task', status: 0, points: 3 },
        { title: 'Weekly safety report template', type: 'task', status: 1, points: 2 },
      ],
    },
  });

  console.log('Seeded 2 demo companies: Lanka Trails Ltd (LTW) and Ceylon Build Co (CBS).');
}

main()
  .catch((e) => {
    console.error('Seed failed:', e instanceof Error ? e.message : e);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());
