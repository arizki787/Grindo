import { beforeEach, describe, expect, it, vi } from 'vitest';

const mockGetUser = vi.fn();
const mockSql = vi.fn();
const mockRevalidatePath = vi.fn();

vi.mock('@/utils/supabase/server', () => ({
  createClient: vi.fn(async () => ({
    auth: {
      getUser: mockGetUser,
    },
  })),
}));

vi.mock('@/app/lib/db', () => ({
  sql: (...args: unknown[]) => mockSql(...args),
}));

vi.mock('next/cache', () => ({
  revalidatePath: (...args: unknown[]) => mockRevalidatePath(...args),
}));

import {
  createTask,
  deleteTask,
  incrementTask,
  updateTask,
} from '@/app/lib/actions/tasks';

function sqlStatement(strings: TemplateStringsArray, ...values: unknown[]) {
  return {
    text: strings.join('?'),
    values,
  };
}

describe('tasks server actions', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockGetUser.mockResolvedValue({ data: { user: { id: 'user-123' } } });
    mockSql.mockImplementation((strings: TemplateStringsArray, ...values: unknown[]) =>
      Promise.resolve([sqlStatement(strings, ...values)])
    );
  });

  describe('createTask', () => {
    it('throws Unauthorized when there is no authenticated user', async () => {
      mockGetUser.mockResolvedValueOnce({ data: { user: null } });
      const formData = new FormData();
      formData.append('name', 'Study');
      formData.append('goal', '3');

      await expect(createTask(formData)).rejects.toThrow('Unauthorized');
      expect(mockSql).not.toHaveBeenCalled();
    });

    it('throws validation error for empty name, goal < 1, or name > 80 chars', async () => {
      const emptyName = new FormData();
      emptyName.append('name', '   ');
      emptyName.append('goal', '2');
      await expect(createTask(emptyName)).rejects.toThrow(
        'Missing or invalid inputs. Failed to create task.'
      );

      const lowGoal = new FormData();
      lowGoal.append('name', 'Valid');
      lowGoal.append('goal', '0');
      await expect(createTask(lowGoal)).rejects.toThrow(
        'Missing or invalid inputs. Failed to create task.'
      );

      const longName = new FormData();
      longName.append('name', 'a'.repeat(81));
      longName.append('goal', '1');
      await expect(createTask(longName)).rejects.toThrow(
        'Missing or invalid inputs. Failed to create task.'
      );

      expect(mockSql).not.toHaveBeenCalled();
    });

    it('inserts a valid task and revalidates root path', async () => {
      const formData = new FormData();
      formData.append('name', '  Deep Work  ');
      formData.append('goal', '4');

      await createTask(formData);

      expect(mockSql).toHaveBeenCalledTimes(1);
      const [strings, ...values] = mockSql.mock.calls[0] as [TemplateStringsArray, ...unknown[]];
      expect(strings.join('?')).toContain('INSERT INTO tasks');
      expect(values).toEqual(['Deep Work', 4, 'user-123']);
      expect(mockRevalidatePath).toHaveBeenCalledWith('/');
    });
  });

  describe('updateTask', () => {
    it('throws when name is blank', async () => {
      await expect(updateTask('task-1', '   ', 3)).rejects.toThrow('Task name cannot be empty');
      expect(mockSql).not.toHaveBeenCalled();
    });

    it('trims and truncates name to 80 chars, clamps/floors goal, and revalidates', async () => {
      const overlongName = `  ${'x'.repeat(90)}  `;
      await updateTask('task-1', overlongName, 0.4);

      expect(mockSql).toHaveBeenCalledTimes(1);
      const [strings, ...values] = mockSql.mock.calls[0] as [TemplateStringsArray, ...unknown[]];
      expect(strings.join('?')).toContain('UPDATE tasks');
      expect(values).toEqual(['x'.repeat(80), 1, 'task-1', 'user-123']);
      expect(mockRevalidatePath).toHaveBeenCalledWith('/');

      vi.clearAllMocks();
      await updateTask('task-2', 'Review PR', 3.9);
      const [, ...values2] = mockSql.mock.calls[0] as [TemplateStringsArray, ...unknown[]];
      expect(values2).toEqual(['Review PR', 3, 'task-2', 'user-123']);
    });
  });

  describe('deleteTask and incrementTask', () => {
    it('soft-deletes task scoped to user.id and revalidates', async () => {
      await deleteTask('task-9');

      expect(mockSql).toHaveBeenCalledTimes(1);
      const [strings, ...values] = mockSql.mock.calls[0] as [TemplateStringsArray, ...unknown[]];
      expect(strings.join('?')).toContain('SET is_deleted = true');
      expect(values).toEqual(['task-9', 'user-123']);
      expect(mockRevalidatePath).toHaveBeenCalledWith('/');
    });

    it('increments task count scoped to user.id and revalidates', async () => {
      await incrementTask('task-9');

      expect(mockSql).toHaveBeenCalledTimes(1);
      const [strings, ...values] = mockSql.mock.calls[0] as [TemplateStringsArray, ...unknown[]];
      expect(strings.join('?')).toContain('SET count = count + 1');
      expect(values).toEqual(['task-9', 'user-123']);
      expect(mockRevalidatePath).toHaveBeenCalledWith('/');
    });
  });
});
