// Common types for the Synkora platform
import { Prisma } from '@prisma/client';

// Re-export Prisma types for convenience
export type {
    User,
    Account,
    Session,
    Team,
    TeamMember,
    Project,
    ProjectInvitation,
    Task,
    Canvas,
    Component,
    DecisionRecord,
    Discussion,
    DiscussionMessage,
    MarkdownFile,
    Spreadsheet,
    GitRepository,
    GitCommit,
    AIMessage,
    Activity,
} from '@prisma/client';

export const Role = {
    OWNER: 'OWNER',
    EDITOR: 'EDITOR',
    VIEWER: 'VIEWER',
} as const;

export type Role = (typeof Role)[keyof typeof Role];
export type TaskStatus = 'TODO' | 'IN_PROGRESS' | 'UNDER_REVIEW' | 'DONE';
export type TaskPriority = 'LOW' | 'MEDIUM' | 'HIGH';
export type ActivityType =
    | 'TASK_CREATED'
    | 'TASK_UPDATED'
    | 'TASK_COMPLETED'
    | 'GIT_COMMIT'
    | 'MARKDOWN_CREATED'
    | 'MARKDOWN_UPDATED'
    | 'AI_SUGGESTION'
    | 'MEMBER_JOINED';
export type InvitationStatus = 'PENDING' | 'ACCEPTED' | 'REJECTED' | 'EXPIRED';

// Type aliases for common use cases
export type UserWithRelations = Prisma.UserGetPayload<{
    include: {
        teamMembers: { include: { team: true } };
        tasks: true;
    };
}>;

export type ProjectWithRelations = Prisma.ProjectGetPayload<{
    include: {
        team: { include: { members: { include: { user: true } } } };
        tasks: true;
        canvas: true;
        markdownFiles: true;
        spreadsheet: true;
        gitRepo: { include: { commits: true } };
        activities: true;
    };
}>;

export type TaskWithRelations = Prisma.TaskGetPayload<{
    include: {
        assignee: true;
        createdBy: true;
        project: true;
    };
}>;
