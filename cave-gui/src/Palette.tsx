import { useContext } from "react";
import { Command } from "cmdk";
import { AppContext } from "./contexts";

export function Palette({ open, setOpen }: { open: boolean; setOpen: (o: boolean) => void }) {
  const app = useContext(AppContext);
  const groups = [...new Set(app.actions.map((a) => a.group))];

  return (
    <Command.Dialog open={open} onOpenChange={setOpen} label="Command palette">
      <Command.Input placeholder="Type a command…" />
      <Command.List>
        <Command.Empty>No matching command.</Command.Empty>
        {groups.map((g) => (
          <Command.Group key={g} heading={g}>
            {app.actions
              .filter((a) => a.group === g)
              .map((a) => (
                <Command.Item
                  key={a.id}
                  value={`${g} ${a.label}`}
                  onSelect={() => {
                    setOpen(false);
                    a.run();
                  }}
                >
                  <span>{a.label}</span>
                  <kbd>{app.keyFor(a.id)}</kbd>
                </Command.Item>
              ))}
          </Command.Group>
        ))}
      </Command.List>
    </Command.Dialog>
  );
}
