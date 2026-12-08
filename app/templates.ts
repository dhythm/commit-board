import type { CreateDeclarationInput } from '../lib/types';

export type DeclarationTemplate = Required<
  Pick<
    CreateDeclarationInput,
    'text' | 'cadence' | 'target' | 'goalType' | 'goalValue' | 'tags'
  >
>;

export const templates: DeclarationTemplate[] = [
  {
    text: '毎朝ランニングする',
    cadence: 'daily',
    target: 1,
    goalType: 'streak',
    goalValue: 30,
    tags: ['運動', '健康'],
  },
  {
    text: '毎週noteを書く',
    cadence: 'weekly',
    target: 1,
    goalType: 'streak',
    goalValue: 12,
    tags: ['創作', '仕事'],
  },
  {
    text: '毎日英会話をやる',
    cadence: 'daily',
    target: 1,
    goalType: 'streak',
    goalValue: 30,
    tags: ['学習'],
  },
  {
    text: '毎朝読書を20分する',
    cadence: 'daily',
    target: 1,
    goalType: 'total',
    goalValue: 100,
    tags: ['学習'],
  },
  {
    text: '週3回筋トレする',
    cadence: 'weekly',
    target: 3,
    goalType: 'streak',
    goalValue: 12,
    tags: ['運動', '健康'],
  },
  {
    text: '毎日体重を測る',
    cadence: 'daily',
    target: 1,
    goalType: 'total',
    goalValue: 100,
    tags: ['健康'],
  },
];
