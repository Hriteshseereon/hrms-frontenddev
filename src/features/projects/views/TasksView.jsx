import { ListTodo } from "lucide-react";
import { TaskBoard } from "@/features/projects/components/TaskBoard";
function TasksPage() {
  return (
    <div className="space-y-6">
      <div>
        <h1 className="flex items-center gap-2 text-2xl font-bold tracking-tight">
          <ListTodo className="text-primary h-6 w-6" /> Task Management
        </h1>
        <p className="text-muted-foreground mt-1 text-sm">
          Assign tasks to employees and track their status.
        </p>
      </div>
      <TaskBoard />
    </div>
  );
}

export default TasksPage;
