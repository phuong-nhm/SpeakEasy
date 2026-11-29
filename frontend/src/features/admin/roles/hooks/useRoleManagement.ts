"use client";

import { useServerMutation, useServerQuery } from "@/hooks/useServerQuery";
import { useState } from "react";
import { queryKeys } from "@/lib/queryKeys";
import roleService from "../services/roleService";
import { CreateIdentityRoleDto, IdentityRoleDto, UpdateIdentityRoleDto, UpdatePermissionsDto } from "../types/roles";

export function useRoleManagement() {
  const [searchQuery, setSearchQuery] = useState("");
  const [mutationError, setError] = useState<string | null>(null);
  const [isRoleModalOpen, setIsRoleModalOpen] = useState(false);
  const [editingRole, setEditingRole] = useState<IdentityRoleDto | null>(null);
  const [permissionRole, setPermissionRole] = useState<IdentityRoleDto | null>(null);
  const rolesQuery = useServerQuery(queryKeys.roles, signal => roleService.getRoles(signal));
  const permissions = useServerQuery(["permissions", { providerName: "R", providerKey: permissionRole?.name }],
    signal => roleService.getPermissions("R", permissionRole!.name, signal), !!permissionRole);
  const saveRole = useServerMutation(async (data: CreateIdentityRoleDto | UpdateIdentityRoleDto) => editingRole ?
    roleService.updateRole(editingRole.id, data as UpdateIdentityRoleDto) : roleService.createRole(data), ["roles", "permissions", "users", "user-roles"]);
  const deleteRole = useServerMutation(roleService.deleteRole, ["roles", "permissions", "users", "user-roles"]);
  const savePermissions = useServerMutation(async (data: UpdatePermissionsDto) => {
    if (!permissionRole) throw new Error("Chưa chọn vai trò.");
    return roleService.updatePermissions("R", permissionRole.name, data);
  }, ["permissions", "users", "roles"]);
  const closeRoleModal = () => { setIsRoleModalOpen(false); setEditingRole(null); };
  const closePermissionModal = () => setPermissionRole(null);
  const handleSaveRole = async (data: CreateIdentityRoleDto | UpdateIdentityRoleDto) => {
    setError(null);
    try { await saveRole.mutateAsync(data); closeRoleModal(); }
    catch (error) { setError(error instanceof Error ? error.message : "Lưu vai trò thất bại."); }
  };
  const handleDeleteRole = async (id: string) => {
    if (!window.confirm("Bạn có chắc chắn muốn xóa vai trò này?")) return;
    setError(null);
    try { await deleteRole.mutateAsync(id); }
    catch (error) { setError(error instanceof Error ? error.message : "Xóa vai trò thất bại."); }
  };
  const handleSavePermissions = async (data: UpdatePermissionsDto) => {
    setError(null);
    try { await savePermissions.mutateAsync(data); closePermissionModal(); }
    catch (error) { setError(error instanceof Error ? error.message : "Lưu quyền thất bại."); }
  };
  return {
    isSaving: saveRole.isPending || savePermissions.isPending,
    roles: (rolesQuery.data ?? []).filter(role => role.name.toLowerCase().includes(searchQuery.trim().toLowerCase())),
    loading: rolesQuery.isLoading || permissions.isLoading || saveRole.isPending || deleteRole.isPending || savePermissions.isPending,
    error: mutationError ?? rolesQuery.error?.message ?? permissions.error?.message ?? null,
    searchQuery, setSearchQuery, isRoleModalOpen, editingRole,
    openCreateRoleModal: () => { setError(null); setEditingRole(null); setIsRoleModalOpen(true); },
    openEditRoleModal: (role: IdentityRoleDto) => { setError(null); setEditingRole(role); setIsRoleModalOpen(true); },
    closeRoleModal, handleSaveRole, handleDeleteRole, isPermissionModalOpen: !!permissionRole, permissionRole,
    permissionData: permissions.data ?? null,
    openPermissionModal: (role: IdentityRoleDto) => { setError(null); setPermissionRole(role); },
    closePermissionModal, handleSavePermissions,
  };
}
