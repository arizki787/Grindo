import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { Task } from '@/app/lib/definition';

vi.mock('@/utils/supabase/client', () => ({
  createClient: () => ({
    auth: {
      signInWithOAuth: vi.fn(),
      signOut: vi.fn(),
    },
  }),
}));

vi.mock('next/navigation', () => ({
  useRouter: () => ({
    refresh: vi.fn(),
  }),
}));

import TaskForm from '@/app/ui/Tasks';

const sampleTasks: Task[] = [
  {
    id: 'task-1',
    name: 'Write tests',
    count: 3,
    goal: 10,
    is_deleted: false,
    created_at: '2026-12-05T00:00:00.000Z',
  },
  {
    id: 'task-2',
    name: 'Overachieved task',
    count: 12,
    goal: 10,
    is_deleted: false,
    created_at: '2026-12-05T00:00:00.000Z',
  },
  {
    id: 'task-3',
    name: 'Deleted task',
    count: 1,
    goal: 2,
    is_deleted: true,
    created_at: '2026-12-05T00:00:00.000Z',
  },
];

describe('TaskForm', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('shows local storage banner in guest mode and hides it when logged in', () => {
    const { rerender } = render(
      <TaskForm
        tasks={[]}
        selectedId={null}
        setSelectedId={vi.fn()}
        isLoggedIn={false}
        onCreate={vi.fn()}
        onUpdate={vi.fn()}
        onDelete={vi.fn()}
      />
    );

    expect(screen.getByText('Using Local Storage')).toBeInTheDocument();

    rerender(
      <TaskForm
        tasks={[]}
        selectedId={null}
        setSelectedId={vi.fn()}
        isLoggedIn={true}
        onCreate={vi.fn()}
        onUpdate={vi.fn()}
        onDelete={vi.fn()}
      />
    );

    expect(screen.queryByText('Using Local Storage')).not.toBeInTheDocument();
  });

  it('filters out deleted tasks and renders empty state when none remain', () => {
    render(
      <TaskForm
        tasks={[sampleTasks[2]]}
        selectedId={null}
        setSelectedId={vi.fn()}
        isLoggedIn={true}
        onCreate={vi.fn()}
        onUpdate={vi.fn()}
        onDelete={vi.fn()}
      />
    );

    expect(screen.queryByText('Deleted task')).not.toBeInTheDocument();
    expect(
      screen.getByText('No tasks yet. Click "Add Task" above to create one.')
    ).toBeInTheDocument();
  });

  it('renders task progress and caps percentage at 100%', () => {
    render(
      <TaskForm
        tasks={sampleTasks}
        selectedId={null}
        setSelectedId={vi.fn()}
        isLoggedIn={true}
        onCreate={vi.fn()}
        onUpdate={vi.fn()}
        onDelete={vi.fn()}
      />
    );

    expect(screen.getByText('Write tests')).toBeInTheDocument();
    expect(screen.getByText('Progress: 3 / 10')).toBeInTheDocument();
    expect(screen.getByText('30%')).toBeInTheDocument();

    expect(screen.getByText('Overachieved task')).toBeInTheDocument();
    expect(screen.getByText('Progress: 12 / 10')).toBeInTheDocument();
    expect(screen.getByText('100%')).toBeInTheDocument();
    expect(screen.queryByText('Deleted task')).not.toBeInTheDocument();
  });

  it('opens Add Task form and submits trimmed name and numeric goal', async () => {
    const onCreate = vi.fn().mockResolvedValue(undefined);

    render(
      <TaskForm
        tasks={[]}
        selectedId={null}
        setSelectedId={vi.fn()}
        isLoggedIn={true}
        onCreate={onCreate}
        onUpdate={vi.fn()}
        onDelete={vi.fn()}
      />
    );

    fireEvent.click(screen.getByRole('button', { name: /add task/i }));

    fireEvent.change(screen.getByPlaceholderText('Task name'), {
      target: { value: '  Ship CI  ' },
    });
    fireEvent.change(screen.getByPlaceholderText('Goal (e.g. 5)'), {
      target: { value: '4' },
    });
    fireEvent.click(screen.getByRole('button', { name: /save task/i }));

    await waitFor(() => {
      expect(onCreate).toHaveBeenCalledWith('Ship CI', 4);
    });
  });

  it('toggles task selection, saves inline edits, and deletes tasks', async () => {
    const setSelectedId = vi.fn();
    const onUpdate = vi.fn().mockResolvedValue(undefined);
    const onDelete = vi.fn().mockResolvedValue(undefined);

    const { rerender } = render(
      <TaskForm
        tasks={[sampleTasks[0]]}
        selectedId={null}
        setSelectedId={setSelectedId}
        isLoggedIn={true}
        onCreate={vi.fn()}
        onUpdate={onUpdate}
        onDelete={onDelete}
      />
    );

    fireEvent.click(screen.getByText('Write tests'));
    expect(setSelectedId).toHaveBeenCalledWith('task-1');

    rerender(
      <TaskForm
        tasks={[sampleTasks[0]]}
        selectedId="task-1"
        setSelectedId={setSelectedId}
        isLoggedIn={true}
        onCreate={vi.fn()}
        onUpdate={onUpdate}
        onDelete={onDelete}
      />
    );

    fireEvent.click(screen.getByText('Write tests'));
    expect(setSelectedId).toHaveBeenCalledWith(null);

    fireEvent.click(screen.getByTitle('Edit task'));
    fireEvent.change(screen.getByPlaceholderText('Task name'), {
      target: { value: '  Updated tests  ' },
    });
    fireEvent.change(screen.getByPlaceholderText('Goal'), {
      target: { value: '8' },
    });
    fireEvent.click(screen.getByTitle('Save (Enter)'));

    await waitFor(() => {
      expect(onUpdate).toHaveBeenCalledWith('task-1', 'Updated tests', 8);
    });

    fireEvent.click(screen.getByTitle('Delete task'));
    expect(onDelete).toHaveBeenCalledWith('task-1');
  });
});
