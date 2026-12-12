import React, { useEffect, useState } from "react";
import { useNavigate } from "react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { AlertTriangle } from "lucide-react";
import { ApiError, api } from "../lib/api.ts";
import { useUiStore } from "../store/ui.ts";
import { Button, Card, Input, Modal } from "../components/ui.tsx";

export default function AccountSettingsPage() {
  const navigate = useNavigate();
  const qc = useQueryClient();
  const { pushToast } = useUiStore();

  const meQuery = useQuery({ queryKey: ["me"], queryFn: api.me });
  const [name, setName] = useState("");
  const [deleteOpen, setDeleteOpen] = useState(false);
  const [deletePassword, setDeletePassword] = useState("");

  useEffect(() => {
    if (meQuery.data?.user.name) setName(meQuery.data.user.name);
  }, [meQuery.data?.user.name]);

  const updateMutation = useMutation({
    mutationFn: () => api.updateAccount({ name }),
    onSuccess: (data) => {
      qc.setQueryData(["me"], data);
      pushToast({ title: "Profile saved", tone: "success" });
    },
    onError: (err) =>
      pushToast({
        title: "Update failed",
        description: err instanceof ApiError ? err.message : undefined,
        tone: "danger",
      }),
  });

  const deleteMutation = useMutation({
    mutationFn: () => api.deleteAccount({ password: deletePassword }),
    onSuccess: () => {
      qc.clear();
      navigate("/", { replace: true });
    },
    onError: (err) =>
      pushToast({
        title: "Could not delete account",
        description: err instanceof ApiError ? err.message : undefined,
        tone: "danger",
      }),
  });

  const user = meQuery.data?.user;

  return (
    <div className="space-y-6 max-w-2xl">
      <div>
        <h1 className="text-xl font-semibold tracking-tight">Account Settings</h1>
        <p className="mt-1 text-xs text-[#a1a1aa]">Manage your personal VANTA profile.</p>
      </div>

      <Card className="p-5 space-y-4">
        <h2 className="text-sm font-semibold">Profile</h2>
        <form
          onSubmit={(e) => {
            e.preventDefault();
            updateMutation.mutate();
          }}
          className="space-y-4"
        >
          <Input label="Email" value={user?.email ?? ""} disabled />
          <Input
            label="Display name"
            value={name}
            onChange={(e) => setName(e.target.value)}
            required
          />
          <Button type="submit" variant="primary" size="sm" disabled={updateMutation.isPending}>
            {updateMutation.isPending ? "Saving…" : "Save Changes"}
          </Button>
        </form>
      </Card>

      <Card className="p-5 border-red-500/25 space-y-3">
        <div className="flex items-center gap-2 text-red-400">
          <AlertTriangle className="h-4 w-4" />
          <h2 className="text-sm font-semibold">Danger Zone</h2>
        </div>
        <p className="text-xs text-[#a1a1aa] leading-relaxed">
          Deleting your account permanently removes all paired devices, revokes all Windows Agent
          credentials, and deletes stored metrics and audit logs.
        </p>
        <Button variant="danger" size="sm" onClick={() => setDeleteOpen(true)}>
          Delete Account
        </Button>
      </Card>

      <Modal
        open={deleteOpen}
        onClose={() => setDeleteOpen(false)}
        title="Delete Account Permanently"
        description="Enter your password to confirm. All paired Windows devices will be disconnected."
      >
        <form
          onSubmit={(e) => {
            e.preventDefault();
            deleteMutation.mutate();
          }}
          className="space-y-4"
        >
          <Input
            label="Password"
            type="password"
            required
            value={deletePassword}
            onChange={(e) => setDeletePassword(e.target.value)}
          />
          <div className="flex justify-end gap-2">
            <Button type="button" variant="ghost" onClick={() => setDeleteOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" variant="danger" disabled={deleteMutation.isPending}>
              {deleteMutation.isPending ? "Deleting…" : "Confirm Delete"}
            </Button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
