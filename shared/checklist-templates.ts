import type { ExperienceType } from './index';

export type ChecklistTemplatePriority = 'LOW' | 'NORMAL' | 'HIGH';

export interface ChecklistTemplateTask {
  title: string;
  priority?: ChecklistTemplatePriority;
}

export interface ChecklistTemplateGroup {
  /** Stable key used by clients when selecting which groups to apply. */
  key: string;
  title: string;
  tasks: ChecklistTemplateTask[];
}

const TEMPLATES: Record<ExperienceType, ChecklistTemplateGroup[]> = {
  TRIP: [
    {
      key: 'trip-prep',
      title: 'Before you go',
      tasks: [
        { title: 'Check passport and visa validity', priority: 'HIGH' },
        { title: 'Book accommodation' },
        { title: 'Arrange travel insurance' },
        { title: 'Download offline maps and tickets' },
        { title: 'Share the itinerary with someone at home', priority: 'LOW' },
      ],
    },
    {
      key: 'trip-packing',
      title: 'Packing',
      tasks: [
        { title: 'Pack chargers, adapters and power bank' },
        { title: 'Pack medication and toiletries' },
        { title: 'Check the weather and pack accordingly' },
        { title: 'Pack documents and a spare card', priority: 'LOW' },
      ],
    },
  ],
  HANGOUT: [
    {
      key: 'hangout-plan',
      title: 'Plan the hangout',
      tasks: [
        { title: 'Pick a date and time' },
        { title: 'Confirm who is coming' },
        { title: 'Choose a place and reserve if needed' },
        { title: 'Agree how to split costs', priority: 'LOW' },
      ],
    },
  ],
  DATE: [
    {
      key: 'date-prep',
      title: 'Date prep',
      tasks: [
        { title: 'Book a table or tickets', priority: 'HIGH' },
        { title: 'Check the weather and plan transport' },
        { title: 'Confirm the meeting point and time' },
        { title: 'Plan a backup if plans change', priority: 'LOW' },
      ],
    },
  ],
  HIKING: [
    {
      key: 'hike-safety',
      title: 'Trail safety',
      tasks: [
        { title: 'Check trail conditions and closures', priority: 'HIGH' },
        { title: 'Pack water, snacks and a first-aid kit', priority: 'HIGH' },
        { title: 'Tell someone your route and return time' },
        { title: 'Check sunrise and sunset times', priority: 'LOW' },
      ],
    },
    {
      key: 'hike-gear',
      title: 'Gear',
      tasks: [
        { title: 'Charge phone and download offline maps' },
        { title: 'Pack layers and rain protection' },
        { title: 'Bring a headlamp and spare battery', priority: 'LOW' },
      ],
    },
  ],
  NIGHT_OUT: [
    {
      key: 'night-plan',
      title: 'Night out',
      tasks: [
        { title: 'Confirm the guest list' },
        { title: 'Check venue entry rules and timings' },
        { title: 'Book transport home', priority: 'HIGH' },
        { title: 'Set a spending limit', priority: 'LOW' },
      ],
    },
  ],
  CUSTOM: [
    {
      key: 'custom-start',
      title: 'Getting started',
      tasks: [
        { title: 'Add the must-do items' },
        { title: 'Confirm dates and who is joining' },
        { title: 'Invite collaborators' },
      ],
    },
  ],
};

/**
 * Build the optional starter checklist for a board from its experience type
 * and selected activities. Selected activities become their own planning group
 * so the template stays useful without inventing place-specific tasks.
 */
export function buildChecklistTemplate(
  experienceType: ExperienceType,
  activityPreferences: readonly string[] = [],
): ChecklistTemplateGroup[] {
  const groups = TEMPLATES[experienceType].map((group) => ({
    ...group,
    tasks: group.tasks.map((task) => ({ ...task })),
  }));
  const activities = activityPreferences
    .map((activity) => activity.trim())
    .filter(Boolean)
    .slice(0, 6);
  if (activities.length > 0) {
    groups.push({
      key: 'activities',
      title: 'Activities to plan',
      tasks: activities.map((activity) => ({
        title: `Plan the ${activity.toLowerCase()}`,
        priority: 'NORMAL',
      })),
    });
  }
  return groups;
}
