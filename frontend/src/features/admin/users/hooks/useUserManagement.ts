"use client";

import { useServerMutation, useServerQuery } from "@/hooks/useServerQuery";
import { useState } from "react";
import { queryKeys } from "@/lib/queryKeys";
import userService from "../services/userService";
import { CreateIdentityUserDto, IdentityUserDto, UpdateIdentityUserDto } from "../types/users";

type UserFilter = { filterText?: string; roleName?: string; };
const equalRoles = (a: string[] = [], b: string[] = []) => JSON.stringify([...a].sort()) === JSON.stringify([...b].sort());
const profileChanged = (a: UpdateIdentityUserDto, b: IdentityUserDto) =>
  ["userName", "name", "surname", "email", "phoneNumber", "isActive", "lockoutEnabled"].some(key =>
    a[key as keyof UpdateIdentityUserDto] !== b[key as keyof IdentityUserDto]) || !!a.password;

export function useUserManagement() {
  const [filter, setFilterState] = useState<UserFilter>({});
  const [skipCount, setSkipCount] = useState(0);
  const [maxResultCount, setMaxResultCountState] = useState(10);
  const [mutationError, setError] = useState<string | null>(null);
  const [selectedUser, setSelectedUser] = useState<IdentityUserDto | null>(null);
  const [editingSnapshot, setEditingSnapshot] = useState<IdentityUserDto | null>(null);
  const [isModalOpen, setIsModalOpen] = useState(false);
  const params = { ...filter, skipCount, maxResultCount };
  const list = useServerQuery(["users", "list", params], signal => userService.getList(params, signal));
  const rolesQuery = useServerQuery(queryKeys.roles, signal => userService.getRoles(signal));
  const needsUserRoles = isModalOpen && !!editingSnapshot && !Array.isArray(editingSnapshot.roleNames);
  const userRoles = useServerQuery(["user-roles", editingSnapshot?.id], signal => userService.getUserRoleNames(editingSnapshot!.id, signal),
    needsUserRoles);
  const userRolesError = needsUserRoles ? userRoles.error : null;
  const editingUser = editingSnapshot ? { ...editingSnapshot, roleNames: editingSnapshot.roleNames ?? userRoles.data } : null;

  const save = useServerMutation(async ({ id, payload, current }: {
    id?: string; payload: CreateIdentityUserDto | UpdateIdentityUserDto; current?: IdentityUserDto;
  }, assertSession) => {
    const { roleNames, ...profile } = payload;
    let user: IdentityUserDto;
    if (!id) user = await userService.create(profile as CreateIdentityUserDto);
    else {
      if (!current) throw new Error("Không tìm thấy người dùng hiện tại.");
      user = profileChanged(payload, current) ? await userService.update(id, {
        ...profile, concurrencyStamp: (payload as UpdateIdentityUserDto).concurrencyStamp || current.concurrencyStamp || "",
      }) : current;
    }
    assertSession();
    let warning: string | null = null;
    if (roleNames && (!id ? roleNames.length > 0 : !equalRoles(roleNames, current?.roleNames))) {
      try {
        await userService.updateRoles(user.id, roleNames);
        assertSession();
        user = { ...user, roleNames };
      } catch (error) {
        warning = `Lưu thông tin người dùng thành công nhưng gán vai trò thất bại. Vui lòng mở lại và thử lại. ${error instanceof Error ? error.message : ""}`;
      }
    }
    assertSession();
    return { user, warning };
  }, ["users", "user-roles", "account-profile"]);
  const remove = useServerMutation(userService.delete, ["users", "user-roles"]);
  const data = list.data?.items ?? [];
  const totalCount = list.data?.totalCount ?? 0;
  const queryError = list.error ?? rolesQuery.error ?? userRolesError;
  const forbidden = (queryError as (Error & { status?: number; }) | null)?.status === 403;
  const error = mutationError ?? (forbidden ? "Bạn không còn quyền xem danh sách người dùng (AbpIdentity.Users)." : queryError?.message) ?? null;
  const updateFilter = (next: Partial<UserFilter>) => { setFilterState(previous => ({ ...previous, ...next })); setSkipCount(0); };
  const closeModal = () => { setIsModalOpen(false); setEditingSnapshot(null); setSelectedUser(null); };
  const openCreateModal = () => { setError(null); setEditingSnapshot(null); setSelectedUser(null); setIsModalOpen(true); };
  const openEditModal = (user: IdentityUserDto) => { setError(null); setEditingSnapshot(user); setSelectedUser(user); setIsModalOpen(true); };
  const saveUser = async (payload: CreateIdentityUserDto | UpdateIdentityUserDto, current: IdentityUserDto | null = editingUser) => {
    setError(null);
    try {
      const result = await save.mutateAsync({ id: current?.id, payload, current: current ?? undefined });
      setSelectedUser(result.user); setIsModalOpen(false); setEditingSnapshot(null); setError(result.warning);
    } catch (error) { setError(error instanceof Error ? error.message : "Lưu người dùng thất bại."); }
  };
  const handleCreateUser = (payload: CreateIdentityUserDto) => saveUser(payload, null);
  const handleUpdateUser = (id: string, payload: UpdateIdentityUserDto) => saveUser(payload,
    editingUser?.id === id ? editingUser : data.find(user => user.id === id) ?? null);
  const handleDeleteUser = async (id: string) => {
    setError(null);
    try { await remove.mutateAsync(id); } catch (error) { setError(error instanceof Error ? error.message : "Xóa người dùng thất bại."); }
  };
  const toggleUserActive = (user: IdentityUserDto) => handleUpdateUser(user.id, {
    ...user, userName: user.userName ?? "", email: user.email ?? "",
    name: user.name ?? "", surname: user.surname ?? "", lockoutEnabled: user.lockoutEnabled ?? false,
    isActive: !user.isActive, password: undefined,
  });
  return {
    data, users: data, roles: rolesQuery.data ?? [], loading: list.isLoading || save.isPending || remove.isPending || (needsUserRoles && userRoles.isLoading),
    isLoadingRoles: needsUserRoles && userRoles.isPending,
    userRolesError, retryUserRoles: () => userRoles.refetch(), isSaving: save.isPending,
    error, pagination: { skipCount, maxResultCount, totalCount }, filter, filterText: filter.filterText, roleName: filter.roleName,
    selectedUser, searchQuery: filter.filterText ?? "", isModalOpen, editingUser,
    setSearchQuery: (filterText: string) => updateFilter({ filterText }), setFilter: updateFilter,
    setFilterText: (filterText?: string) => updateFilter({ filterText }), setRoleName: (roleName?: string) => updateFilter({ roleName }),
    setSkipCount, setMaxResultCount: (value: number) => { setMaxResultCountState(value); setSkipCount(0); }, setSelectedUser,
    openCreateModal, openEditModal, closeModal, handleFetchUsers: () => list.refetch(),
    handleCreateUser, handleUpdateUser, handleSaveUser: saveUser, handleDeleteUser, toggleUserActive,
  };
}
