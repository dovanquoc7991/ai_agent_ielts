import React, { useState } from "react";
import { useQuery, useMutation } from "@tanstack/react-query";
import { Card, CardHeader, CardTitle, CardContent } from "@components/ui/card";
import { Skeleton } from "@components/ui/skeleton";
import { Button } from "@components/ui/button";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogTitle,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTrigger,
} from "@components/ui/alert-dialog";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@components/ui/dialog";
import { Calendar } from "@components/ui/calendar";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@components/ui/popover";
import { Input } from "@components/ui/input";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@components/ui/dropdown-menu";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@components/ui/select";
import { useToast } from "@hooks/use-toast";
import { queryClient } from "@lib/queryClient";
import { me as useMe } from "@hooks/use-user";
import {
  MoreHorizontal,
  Search,
  Filter,
  ChevronLeft,
  ChevronRight,
  UserX,
  UserCheck,
  Trash2,
  Edit3,
  Calendar as CalendarIcon,
  Users,
} from "lucide-react";
import { Badge } from "@components/ui/badge";
import { format } from "date-fns";
import { cn } from "@lib/utils";
import { Pagination } from "@components/pagination";

interface User {
  id: number;
  firstName: string;
  lastName: string;
  email: string;
  created_at: string;
  status: "active" | "disabled";
  expires_at?: string;
}

const ITEMS_PER_PAGE = 1000;

const SUMMARY_CARD_STYLES = [
  {
    shell: "border-sky-100 bg-gradient-to-br from-sky-50/80 via-white to-cyan-50/70",
    icon: "text-sky-600",
    accent: "from-sky-500 via-cyan-400 to-sky-300",
  },
  {
    shell: "border-emerald-100 bg-gradient-to-br from-emerald-50/80 via-white to-teal-50/70",
    icon: "text-emerald-600",
    accent: "from-emerald-500 via-teal-400 to-emerald-300",
  },
  {
    shell: "border-rose-100 bg-gradient-to-br from-rose-50/80 via-white to-orange-50/70",
    icon: "text-rose-600",
    accent: "from-rose-500 via-orange-400 to-rose-300",
  },
] as const;

const UserListPage: React.FC = () => {
  const { toast } = useToast();
  const { data: currentUser } = useMe();
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState("all");
  const [sortOrder, setSortOrder] = useState<"desc" | "asc">("desc");
  const [currentPage, setCurrentPage] = useState(1);
  const [isEditDialogOpen, setIsEditDialogOpen] = useState(false);
  const [selectedUser, setSelectedUser] = useState<User | null>(null);
  const [newExpiryDate, setNewExpiryDate] = useState<Date | undefined>(
    undefined
  );
  const [isBulkExpiryDialogOpen, setIsBulkExpiryDialogOpen] = useState(false);
  const [bulkNewExpiryDate, setBulkNewExpiryDate] = useState<
    Date | undefined
  >(undefined);
  const [selectedUserIds, setSelectedUserIds] = useState<number[]>([]);

  const selectAllCheckboxRef = React.useRef<HTMLInputElement>(null);

  const { data: users = [], isLoading: loading } = useQuery<User[]>({
    queryKey: ["users"],
    queryFn: async () => {
      const { apiRequest } = await import("@/assets/lib/queryClient");
      const token =
        sessionStorage.getItem("auth_token") ||
        localStorage.getItem("auth_token");
      return apiRequest("GET", "/api/users", undefined, token);
    },
  });

  const deleteUserMutation = useMutation({
    mutationFn: async (userId: number) => {
      const { apiRequest } = await import("@/assets/lib/queryClient");
      const token =
        sessionStorage.getItem("auth_token") ||
        localStorage.getItem("auth_token");
      return apiRequest("DELETE", `/api/users/${userId}`, undefined, token);
    },
    onSuccess: () => {
      toast({
        title: "Success",
        description: "User deleted successfully.",
        duration: 3000,
      });
      queryClient.invalidateQueries({ queryKey: ["users"] });
    },
    onError: (error: any) => {
      toast({
        title: "Error",
        description: error.message || "Failed to delete user.",
        variant: "destructive",
        duration: 3000,
      });
    },
  });

  const updateUserStatusMutation = useMutation({
    mutationFn: async ({
      userId,
      status,
    }: {
      userId: number;
      status: "active" | "disabled";
    }) => {
      const { apiRequest } = await import("@/assets/lib/queryClient");
      const token =
        sessionStorage.getItem("auth_token") ||
        localStorage.getItem("auth_token");
      return apiRequest("PUT", `/api/users/${userId}/status`, { status }, token);
    },
    onSuccess: () => {
      toast({
        title: "Success",
        description: "User status updated successfully.",
        duration: 3000,
      });
      queryClient.invalidateQueries({ queryKey: ["users"] });
    },
    onError: (error: any) => {
      toast({
        title: "Error",
        description: error.message || "Failed to update user status.",
        variant: "destructive",
        duration: 3000,
      });
    },
  });

  const updateUserMutation = useMutation({
    mutationFn: async ({
      userId,
      expires_at,
    }: {
      userId: number;
      expires_at: string | null;
    }) => {
      const { apiRequest } = await import("@/assets/lib/queryClient");
      const token =
        sessionStorage.getItem("auth_token") ||
        localStorage.getItem("auth_token");
      return apiRequest("PUT", `/api/users/${userId}`, { expires_at }, token);
    },
    onSuccess: () => {
      toast({
        title: "Success",
        description: "User expiration date updated successfully.",
        duration: 3000,
      });
      queryClient.invalidateQueries({ queryKey: ["users"] });
      setIsEditDialogOpen(false);
    },
    onError: (error: any) => {
      toast({
        title: "Error",
        description: error.message || "Failed to update user.",
        variant: "destructive",
        duration: 3000,
      });
    },
  });

  const bulkDeleteUsersMutation = useMutation({
    mutationFn: async (userIds: number[]) => {
      const { apiRequest } = await import("@/assets/lib/queryClient");
      const token =
        sessionStorage.getItem("auth_token") ||
        localStorage.getItem("auth_token");
      return apiRequest("POST", `/api/users/bulk-delete`, { userIds }, token);
    },
    onSuccess: () => {
      toast({
        title: "Success",
        description: "Selected users deleted successfully.",
        duration: 3000,
      });
      queryClient.invalidateQueries({ queryKey: ["users"] });
      setSelectedUserIds([]);
    },
    onError: (error: any) => {
      toast({
        title: "Error",
        description: error.message || "Failed to delete selected users.",
        variant: "destructive",
        duration: 3000,
      });
    },
  });

  const bulkUpdateStatusMutation = useMutation({
    mutationFn: async ({
      userIds,
      status,
    }: {
      userIds: number[];
      status: "active" | "disabled";
    }) => {
      const { apiRequest } = await import("@/assets/lib/queryClient");
      const token =
        sessionStorage.getItem("auth_token") ||
        localStorage.getItem("auth_token");
      return apiRequest(
        "POST",
        `/api/users/bulk-status-update`,
        { userIds, status },
        token
      );
    },
    onSuccess: () => {
      toast({
        title: "Success",
        description: "Selected users' status updated successfully.",
        duration: 3000,
      });
      queryClient.invalidateQueries({ queryKey: ["users"] });
      setSelectedUserIds([]);
    },
    onError: (error: any) => {
      toast({
        title: "Error",
        description: error.message || "Failed to update status for selected users.",
        variant: "destructive",
        duration: 3000,
      });
    },
  });

  const bulkUpdateExpiryMutation = useMutation({
    mutationFn: async ({
      userIds,
      expires_at,
    }: {
      userIds: number[];
      expires_at: string | null;
    }) => {
      const { apiRequest } = await import("@/assets/lib/queryClient");
      const token =
        sessionStorage.getItem("auth_token") ||
        localStorage.getItem("auth_token");
      return apiRequest(
        "POST",
        `/api/users/bulk-expiry-update`,
        { userIds, expires_at },
        token
      );
    },
    onSuccess: () => {
      toast({
        title: "Success",
        description: "Selected users' expiration date updated successfully.",
        duration: 3000,
      });
      queryClient.invalidateQueries({ queryKey: ["users"] });
      setSelectedUserIds([]);
      setIsBulkExpiryDialogOpen(false);
    },
    onError: (error: any) => {
      toast({
        title: "Error",
        description:
          error.message ||
          "Failed to update expiration date for selected users.",
        variant: "destructive",
        duration: 3000,
      });
    },
  });

  const filteredUsers = users
    .filter((user) => {
      const query = search.toLowerCase();
      const matchText =
        user.firstName.toLowerCase().includes(query) ||
        user.lastName.toLowerCase().includes(query) ||
        user.email.toLowerCase().includes(query);

      const matchStatus =
        statusFilter === "all" ||
        (statusFilter === "active" && user.status === "active") ||
        (statusFilter === "disabled" && user.status === "disabled");

      return matchText && matchStatus;
    })
    .sort((a, b) => {
      const timeA = new Date(a.created_at).getTime();
      const timeB = new Date(b.created_at).getTime();
      return sortOrder === "desc" ? timeB - timeA : timeA - timeB;
    });

  const totalPages = Math.ceil(filteredUsers.length / ITEMS_PER_PAGE);
  const paginatedUsers = filteredUsers.slice(
    (currentPage - 1) * ITEMS_PER_PAGE,
    currentPage * ITEMS_PER_PAGE
  );

  const handleSelectUser = (userId: number) => {
    setSelectedUserIds((prev) =>
      prev.includes(userId)
        ? prev.filter((id) => id !== userId)
        : [...prev, userId]
    );
  };

  const handleSelectAll = (e: React.ChangeEvent<HTMLInputElement>) => {
    if (e.target.checked) {
      const allIdsOnPage = paginatedUsers
        .filter((user) => user.id !== currentUser?.id)
        .map((user) => user.id);
      setSelectedUserIds(allIdsOnPage);
    } else {
      setSelectedUserIds([]);
    }
  };

  React.useEffect(() => {
    setSelectedUserIds([]);
  }, [currentPage, statusFilter, search, sortOrder]);

  React.useEffect(() => {
    if (selectAllCheckboxRef.current) {
      const numSelected = selectedUserIds.length;
      const numOnPage = paginatedUsers.filter(u => u.id !== currentUser?.id).length;
      selectAllCheckboxRef.current.checked =
        numSelected === numOnPage && numOnPage > 0;
      selectAllCheckboxRef.current.indeterminate =
        numSelected > 0 && numSelected < numOnPage;
    }
  }, [selectedUserIds, paginatedUsers, currentUser]);

  return (
    <>
      <div className="relative min-h-screen overflow-hidden bg-[radial-gradient(circle_at_top_left,_rgba(56,189,248,0.14),_transparent_28%),radial-gradient(circle_at_top_right,_rgba(168,85,247,0.12),_transparent_25%),radial-gradient(circle_at_bottom_left,_rgba(34,197,94,0.10),_transparent_26%),linear-gradient(180deg,_#f8fbff_0%,_#eef6ff_45%,_#f8fafc_100%)]">
        <div className="pointer-events-none absolute -left-24 top-16 h-72 w-72 rounded-full bg-sky-300/20 blur-3xl" />
        <div className="pointer-events-none absolute right-0 top-40 h-80 w-80 rounded-full bg-violet-300/15 blur-3xl" />
        <div className="pointer-events-none absolute bottom-0 left-1/4 h-96 w-96 rounded-full bg-emerald-300/15 blur-3xl" />

      <header className="relative z-10 border-b border-white/70 bg-white/75 px-4 py-4 shadow-sm backdrop-blur-xl md:px-6">
          <div className="flex items-center justify-between">
            <div>
              <div className="mb-2 inline-flex rounded-full border border-sky-200 bg-sky-50 px-3 py-1 text-xs font-semibold uppercase tracking-[0.18em] text-sky-700">
                Admin
              </div>
              <h2 className="text-2xl font-bold text-slate-900">User Management</h2>
              <p className="mt-1 text-sm text-slate-600">
                Manage and view all registered users in the system
              </p>
            </div>
          </div>
        </header>
        
        <div className="relative z-10 p-4 md:p-6">
          <div className="mb-6 grid grid-cols-1 gap-6 sm:grid-cols-2 lg:grid-cols-3">
            <Card className={`overflow-hidden border shadow-lg backdrop-blur-xl ${SUMMARY_CARD_STYLES[0].shell}`}>
              <div className={`h-1 bg-gradient-to-r ${SUMMARY_CARD_STYLES[0].accent}`} />
              <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
                <CardTitle className="text-sm font-medium text-slate-700">Total Users</CardTitle>
                <Users className={`h-4 w-4 ${SUMMARY_CARD_STYLES[0].icon}`} />
              </CardHeader>
              <CardContent>
                <div className="text-2xl font-bold text-slate-900">
                  {loading ? <Skeleton className="h-8 w-16" /> : users.length}
                </div>
                <p className="text-xs text-slate-500">
                  Total registered users in the system
                </p>
              </CardContent>
            </Card>
            <Card className={`overflow-hidden border shadow-lg backdrop-blur-xl ${SUMMARY_CARD_STYLES[1].shell}`}>
              <div className={`h-1 bg-gradient-to-r ${SUMMARY_CARD_STYLES[1].accent}`} />
              <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
                <CardTitle className="text-sm font-medium text-slate-700">Active Users</CardTitle>
                <UserCheck className={`h-4 w-4 ${SUMMARY_CARD_STYLES[1].icon}`} />
              </CardHeader>
              <CardContent>
                <div className="text-2xl font-bold text-slate-900">
                  {loading ? <Skeleton className="h-8 w-16" /> : users.filter(u => u.status === 'active').length}
                </div>
                <p className="text-xs text-slate-500">
                  Users with active accounts
                </p>
              </CardContent>
            </Card>
            <Card className={`overflow-hidden border shadow-lg backdrop-blur-xl ${SUMMARY_CARD_STYLES[2].shell}`}>
              <div className={`h-1 bg-gradient-to-r ${SUMMARY_CARD_STYLES[2].accent}`} />
              <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
                <CardTitle className="text-sm font-medium text-slate-700">Disabled Users</CardTitle>
                <UserX className={`h-4 w-4 ${SUMMARY_CARD_STYLES[2].icon}`} />
              </CardHeader>
              <CardContent>
                <div className="text-2xl font-bold text-slate-900">
                  {loading ? <Skeleton className="h-8 w-16" /> : users.filter(u => u.status === 'disabled').length}
                </div>
                <p className="text-xs text-slate-500">
                  Users with disabled accounts
                </p>
              </CardContent>
            </Card>
          </div>
          <Card className="overflow-hidden border-white/70 bg-white/80 shadow-xl backdrop-blur-xl">
            <CardHeader className="border-b border-slate-100/80 bg-gradient-to-r from-white/80 to-sky-50/40 pb-3">
              <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
                <div>
                  <CardTitle className="text-lg font-semibold text-slate-900">User List</CardTitle>
                  <p className="mt-1 text-sm text-slate-500">Filter, sort, and manage registered users.</p>
                </div>

                <div className="flex flex-col sm:flex-row gap-3 sm:items-center w-full sm:w-auto">
                  <div className="relative max-w-xs w-full">
                    <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                    <Input
                      placeholder="Search users..."
                      value={search}
                      onChange={(e) => {
                        setSearch(e.target.value);
                        setCurrentPage(1);
                      }}
                      className="pl-10"
                    />
                  </div>

                  <div className="flex gap-2">
                    <Select
                      value={statusFilter}
                      onValueChange={(value) => {
                        setStatusFilter(value);
                        setCurrentPage(1);
                      }}
                    >
                      <SelectTrigger className="w-[130px]">
                        <Filter className="h-4 w-4 mr-2" />
                        <SelectValue placeholder="Status" />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="all">All Statuses</SelectItem>
                        <SelectItem value="active">Active</SelectItem>
                        <SelectItem value="disabled">Disabled</SelectItem>
                      </SelectContent>
                    </Select>

                    <Select
                      value={sortOrder}
                      onValueChange={(value: "asc" | "desc") => setSortOrder(value)}
                    >
                      <SelectTrigger className="w-[150px]">
                        <SelectValue placeholder="Sort by" />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="desc">Newest First</SelectItem>
                        <SelectItem value="asc">Oldest First</SelectItem>
                      </SelectContent>
                    </Select>
                  </div>
                </div>
              </div>
            </CardHeader>
            
            <CardContent>
              {selectedUserIds.length > 0 && (
                <div className="mb-4 flex flex-col items-start justify-between gap-3 rounded-2xl border border-sky-100 bg-sky-50/70 p-3 shadow-sm sm:flex-row sm:items-center">
                  <span className="text-sm font-medium text-sky-900">
                    {selectedUserIds.length} user(s) selected
                  </span>
                  <div className="flex flex-wrap items-center gap-2">
                    <Button variant="outline" size="sm" onClick={() => bulkUpdateStatusMutation.mutate({ userIds: selectedUserIds, status: 'active' })} className="flex-grow sm:flex-grow-0">
                      <UserCheck className="h-4 w-4 mr-2" /> Enable
                    </Button>
                    <Button variant="outline" size="sm" onClick={() => bulkUpdateStatusMutation.mutate({ userIds: selectedUserIds, status: 'disabled' })} className="flex-grow sm:flex-grow-0">
                      <UserX className="h-4 w-4 mr-2" /> Disable
                    </Button>
                    <Button variant="outline" size="sm" onClick={() => setIsBulkExpiryDialogOpen(true)} className="flex-grow sm:flex-grow-0">
                      <CalendarIcon className="h-4 w-4 mr-2" /> Set Expiry
                    </Button>
                    <AlertDialog>
                      <AlertDialogTrigger asChild>
                        <Button variant="destructive" size="sm" className="flex-grow sm:flex-grow-0">
                          <Trash2 className="h-4 w-4 mr-2" /> Delete
                        </Button>
                      </AlertDialogTrigger>
                      <AlertDialogContent>
                        <AlertDialogHeader>
                          <AlertDialogTitle>Are you absolutely sure?</AlertDialogTitle>
                          <AlertDialogDescription>
                            This will permanently delete the selected {selectedUserIds.length} user(s). This action cannot be undone.
                          </AlertDialogDescription>
                        </AlertDialogHeader>
                        <AlertDialogFooter>
                          <AlertDialogCancel>Cancel</AlertDialogCancel>
                          <AlertDialogAction
                            onClick={() => bulkDeleteUsersMutation.mutate(selectedUserIds)}
                            className="bg-red-600 hover:bg-red-700"
                            disabled={bulkDeleteUsersMutation.isPending}
                          >
                            {bulkDeleteUsersMutation.isPending ? "Deleting..." : "Delete Selected"}
                          </AlertDialogAction>
                        </AlertDialogFooter>
                      </AlertDialogContent>
                    </AlertDialog>
                  </div>
                </div>
              )}
              {loading ? (
                <div className="space-y-4">
                  {[...Array(5)].map((_, i) => (
                    <div key={i} className="flex items-center justify-between rounded-2xl border border-slate-200/80 bg-white/70 p-4 shadow-sm">
                      <div className="flex items-center space-x-4">
                        <Skeleton className="h-10 w-10 rounded-full" />
                        <div className="space-y-2">
                          <Skeleton className="h-4 w-32" />
                          <Skeleton className="h-3 w-48" />
                        </div>
                      </div>
                      <Skeleton className="h-8 w-24" />
                    </div>
                  ))}
                </div>
              ) : paginatedUsers.length === 0 ? (
                <div className="py-12 text-center">
                  <div className="mx-auto mb-4 h-16 w-16 text-slate-400">
                    <UserX className="h-16 w-16" />
                  </div>
                  <h3 className="mb-1 text-lg font-medium text-slate-900">No users found</h3>
                  <p className="text-slate-500">Try adjusting your search or filter to find what you're looking for.</p>
                </div>
              ) : (
                <>
                  {/* Desktop Table View */}
                  <div className="hidden overflow-x-auto rounded-2xl border border-slate-200/70 bg-white/80 shadow-lg backdrop-blur-xl md:block">
                    <table className="min-w-full table-fixed border-separate border-spacing-0">
                      <thead className="bg-gradient-to-r from-slate-50 to-sky-50/60">
                        <tr>
                          <th scope="col" className="border-b border-slate-100 p-4 w-12">
                            <div className="flex items-center">
                              <input
                                ref={selectAllCheckboxRef}
                                id="checkbox-all-search"
                                type="checkbox"
                                onChange={handleSelectAll}
                                className="h-4 w-4 text-blue-600 bg-gray-100 border-gray-300 rounded focus:ring-blue-500"
                              />
                              <label htmlFor="checkbox-all-search" className="sr-only">checkbox</label>
                            </div>
                          </th>
                          <th scope="col" className="border-b border-slate-100 px-4 py-3 text-left text-xs font-medium uppercase tracking-wider text-slate-500 w-[36%]">
                            User
                          </th>
                          <th scope="col" className="border-b border-slate-100 px-4 py-3 text-left text-xs font-medium uppercase tracking-wider text-slate-500 w-[13%]">
                            Status
                          </th>
                          <th scope="col" className="border-b border-slate-100 px-4 py-3 text-left text-xs font-medium uppercase tracking-wider text-slate-500 w-[13%]">
                            Created
                          </th>
                          <th scope="col" className="border-b border-slate-100 px-4 py-3 text-left text-xs font-medium uppercase tracking-wider text-slate-500 w-[13%]">
                            Expires
                          </th>
                          <th scope="col" className="sticky right-0 z-20 border-b border-slate-100 bg-gradient-to-r from-white/95 to-sky-50/70 px-4 py-3 text-right text-xs font-medium uppercase tracking-wider text-slate-500 w-[12%]">
                            Actions
                          </th>
                        </tr>
                      </thead>
                      <tbody className="bg-transparent">
                        {paginatedUsers.map((user, idx) => {
                          const isEvenRow = idx % 2 === 0;
                          return (
                          <tr
                            key={user.id}
                            className={`transition-colors ${
                              isEvenRow ? "bg-white/85" : "bg-sky-50/35"
                            } hover:bg-sky-50/70`}
                          >
                            <td className="border-b border-slate-100 w-4 p-4">
                              <div className="flex items-center">
                                <input
                                  id={`checkbox-table-search-${user.id}`}
                                  type="checkbox"
                                  checked={selectedUserIds.includes(user.id)}
                                  onChange={() => handleSelectUser(user.id)}
                                  disabled={currentUser?.id === user.id}
                                  className="h-4 w-4 text-blue-600 bg-gray-100 border-gray-300 rounded focus:ring-blue-500 disabled:cursor-not-allowed disabled:opacity-50"
                                />
                                <label htmlFor={`checkbox-table-search-${user.id}`} className="sr-only">checkbox</label>
                              </div>
                            </td>
                            <td className="border-b border-slate-100 px-4 py-4">
                              <div className="flex min-w-0 items-start gap-4">
                                <div className={`flex h-11 w-11 flex-shrink-0 items-center justify-center rounded-2xl shadow-sm ring-1 ring-white/80 ${
                                  isEvenRow
                                    ? "bg-gradient-to-br from-sky-100 to-cyan-100"
                                    : "bg-gradient-to-br from-violet-100 to-fuchsia-100"
                                }`}>
                                  <span className="text-sm font-medium text-slate-700">
                                    {user.firstName.charAt(0)}{user.lastName.charAt(0)}
                                  </span>
                                </div>
                                <div className="min-w-0 flex-1">
                                  <div className="truncate text-[15px] font-medium leading-5 text-slate-700">
                                    {user.firstName} {user.lastName}
                                  </div>
                                  <div className="mt-1 truncate text-sm leading-5 text-slate-500">
                                    {user.email}
                                  </div>
                                </div>
                              </div>
                            </td>
                            <td className="border-b border-slate-100 px-4 py-4 whitespace-nowrap">
                              <Badge 
                                variant={user.status === "active" ? "default" : "secondary"}
                                className={user.status === "active" 
                                  ? "border-emerald-200 bg-emerald-50 text-emerald-700 hover:bg-emerald-50" 
                                  : "border-slate-200 bg-slate-100 text-slate-700 hover:bg-slate-100"
                                }
                              >
                                {user.status === "active" ? "Active" : "Disabled"}
                              </Badge>
                            </td>
                            <td className="border-b border-slate-100 px-4 py-4 whitespace-nowrap text-sm text-slate-500">
                              {new Date(user.created_at).toLocaleDateString()}
                            </td>
                            <td className="border-b border-slate-100 px-4 py-4 whitespace-nowrap text-sm text-slate-500">
                              {user.expires_at
                                ? new Date(user.expires_at).toLocaleDateString()
                                : <span className="text-slate-400">N/A</span>}
                            </td>
                            <td
                              className={`sticky right-0 z-10 border-b border-slate-100 px-4 py-4 whitespace-nowrap text-right text-sm font-medium backdrop-blur ${
                                isEvenRow ? "bg-white/95" : "bg-sky-50/70"
                              }`}
                            >
                              <DropdownMenu>
                                <DropdownMenuTrigger asChild>
                                  <Button variant="ghost" className="h-8 w-8 p-0 text-slate-600 hover:bg-slate-100 hover:text-slate-900">
                                    <span className="sr-only">Open menu</span>
                                    <MoreHorizontal className="h-4 w-4" />
                                  </Button>
                                </DropdownMenuTrigger>
                                <DropdownMenuContent align="end">
                                  <DropdownMenuItem
                                    disabled={currentUser?.id === user.id}
                                    onClick={() =>
                                      updateUserStatusMutation.mutate({
                                        userId: user.id,
                                        status: user.status === "active" ? "disabled" : "active",
                                      })
                                    }
                                  >
                                    {user.status === "active" ? (
                                      <>
                                        <UserX className="mr-2 h-4 w-4" />
                                        Disable User
                                      </>
                                    ) : (
                                      <>
                                        <UserCheck className="mr-2 h-4 w-4" />
                                        Enable User
                                      </>
                                    )}
                                  </DropdownMenuItem>
                                  <DropdownMenuItem
                                    disabled={currentUser?.id === user.id}
                                    onSelect={() => {
                                      setSelectedUser(user);
                                      setNewExpiryDate(user.expires_at ? new Date(user.expires_at) : undefined);
                                      setIsEditDialogOpen(true);
                                    }}
                                  >
                                    <Edit3 className="mr-2 h-4 w-4" />
                                    <span>Set Expiry Date</span>
                                  </DropdownMenuItem>
                                  <AlertDialog>
                                    <AlertDialogTrigger asChild>
                                      <DropdownMenuItem 
                                        onSelect={(e) => e.preventDefault()}
                                        disabled={currentUser?.id === user.id}
                                        className="text-red-600 focus:text-red-600"
                                      >
                                        <Trash2 className="mr-2 h-4 w-4" />
                                        Delete User
                                      </DropdownMenuItem>
                                    </AlertDialogTrigger>
                                    <AlertDialogContent>
                                      <AlertDialogHeader>
                                        <AlertDialogTitle>Are you sure?</AlertDialogTitle>
                                        <AlertDialogDescription>
                                          This action cannot be undone. This will permanently delete the account of{" "}
                                          <span className="font-semibold">{user.firstName} {user.lastName}</span>.
                                        </AlertDialogDescription>
                                      </AlertDialogHeader>
                                      <AlertDialogFooter>
                                        <AlertDialogCancel>Cancel</AlertDialogCancel>
                                        <AlertDialogAction
                                          onClick={() => deleteUserMutation.mutate(user.id)}
                                          className="bg-red-600 hover:bg-red-700"
                                        >
                                          Delete User
                                        </AlertDialogAction>
                                      </AlertDialogFooter>
                                    </AlertDialogContent>
                                  </AlertDialog>
                                </DropdownMenuContent>
                              </DropdownMenu>
                            </td>
                          </tr>
                        );})}
                      </tbody>
                    </table>
                  </div>

                  {/* Mobile Card View */}
                  <div className="block md:hidden space-y-3">
                    {paginatedUsers.map((user, idx) => (
                      <Card
                        key={user.id}
                        className={`overflow-hidden border-slate-200/70 p-4 shadow-lg backdrop-blur-xl ${
                          idx % 2 === 0
                            ? "bg-white/80"
                            : "bg-sky-50/50"
                        }`}
                      >
                        <div className="flex items-start gap-3">
                          <div className="flex items-center h-10 pt-1">
                            <input
                              id={`checkbox-mobile-${user.id}`}
                              type="checkbox"
                              checked={selectedUserIds.includes(user.id)}
                              onChange={() => handleSelectUser(user.id)}
                              disabled={currentUser?.id === user.id}
                              className="h-4 w-4 text-blue-600 bg-gray-100 border-gray-300 rounded focus:ring-blue-500 disabled:cursor-not-allowed disabled:opacity-50"
                            />
                          </div>
                          <div className="flex-1">
                            <div className="flex items-start justify-between gap-3">
                              <div className="min-w-0">
                                <div className="truncate text-sm font-medium text-slate-700">
                                  {user.firstName} {user.lastName}
                                </div>
                                <div className="mt-1 truncate text-sm text-slate-500">{user.email}</div>
                                <div className="mt-2 flex flex-wrap items-center gap-2 text-[11px] font-medium text-slate-500">
                                  <span className="rounded-full bg-slate-100 px-2 py-1">
                                    ID #{user.id}
                                  </span>
                                  <span className="rounded-full bg-white/80 px-2 py-1 ring-1 ring-slate-200/80">
                                    Profile row
                                  </span>
                                </div>
                              </div>
                              <DropdownMenu>
                                <DropdownMenuTrigger asChild>
                                  <Button variant="ghost" className="h-8 w-8 p-0 -mt-1 -mr-2">
                                    <span className="sr-only">Open menu</span>
                                    <MoreHorizontal className="h-4 w-4" />
                                  </Button>
                                </DropdownMenuTrigger>
                                <DropdownMenuContent align="end">
                                  <DropdownMenuItem
                                    disabled={currentUser?.id === user.id}
                                    onClick={() => updateUserStatusMutation.mutate({ userId: user.id, status: user.status === "active" ? "disabled" : "active" })}
                                  >
                                    {user.status === "active" ? <><UserX className="mr-2 h-4 w-4" />Disable</> : <><UserCheck className="mr-2 h-4 w-4" />Enable</>}
                                  </DropdownMenuItem>
                                  <DropdownMenuItem
                                    disabled={currentUser?.id === user.id}
                                    onSelect={() => {
                                      setSelectedUser(user);
                                      setNewExpiryDate(user.expires_at ? new Date(user.expires_at) : undefined);
                                      setIsEditDialogOpen(true);
                                    }}
                                  >
                                    <Edit3 className="mr-2 h-4 w-4" />
                                    <span>Set Expiry Date</span>
                                  </DropdownMenuItem>
                                  <AlertDialog>
                                    <AlertDialogTrigger asChild>
                                      <DropdownMenuItem onSelect={(e) => e.preventDefault()} disabled={currentUser?.id === user.id} className="text-red-600 focus:text-red-600">
                                        <Trash2 className="mr-2 h-4 w-4" /> Delete User
                                      </DropdownMenuItem>
                                    </AlertDialogTrigger>
                                    <AlertDialogContent>
                                      <AlertDialogHeader>
                                        <AlertDialogTitle>Are you sure?</AlertDialogTitle>
                                        <AlertDialogDescription>
                                          This will permanently delete the account of <span className="font-semibold">{user.firstName} {user.lastName}</span>.
                                        </AlertDialogDescription>
                                      </AlertDialogHeader>
                                      <AlertDialogFooter>
                                        <AlertDialogCancel>Cancel</AlertDialogCancel>
                                        <AlertDialogAction onClick={() => deleteUserMutation.mutate(user.id)} className="bg-red-600 hover:bg-red-700">
                                          Delete User
                                        </AlertDialogAction>
                                      </AlertDialogFooter>
                                    </AlertDialogContent>
                                  </AlertDialog>
                                </DropdownMenuContent>
                              </DropdownMenu>
                            </div>
                            <div className="mt-2 flex items-center justify-between text-xs">
                              <Badge variant={user.status === "active" ? "default" : "secondary"} className={cn("text-xs shadow-sm", user.status === "active" ? "border-emerald-200 bg-emerald-50 text-emerald-700" : "border-slate-200 bg-slate-100 text-slate-700")}>
                                {user.status === "active" ? "Active" : "Disabled"}
                              </Badge>
                              <div className="text-right text-slate-500">
                                <div>Created: {new Date(user.created_at).toLocaleDateString()}</div>
                                <div>Expires: {user.expires_at ? new Date(user.expires_at).toLocaleDateString() : 'N/A'}</div>
                              </div>
                            </div>
                          </div>
                        </div>
                      </Card>
                    ))}
                  </div>

                  {/* Pagination */}
                  {totalPages > 1 && (
                    <div className="mt-6 flex items-center justify-between px-2">
                      <div className="text-sm text-slate-600">
                        Showing <span className="font-medium">{(currentPage - 1) * ITEMS_PER_PAGE + 1}</span> to{" "}
                        <span className="font-medium">
                          {Math.min(currentPage * ITEMS_PER_PAGE, filteredUsers.length)}
                        </span> of{" "}
                        <span className="font-medium">{filteredUsers.length}</span> results
                      </div>
                      <Pagination
                        currentPage={currentPage}
                        totalPages={totalPages}
                        onPageChange={setCurrentPage}
                        className="mt-0"
                      />
                    </div>
                  )}
                </>
              )}
            </CardContent>
          </Card>
        </div>
      <Dialog open={isEditDialogOpen} onOpenChange={setIsEditDialogOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>
              Set Expiry Date for {selectedUser?.firstName}{" "}
              {selectedUser?.lastName}
            </DialogTitle>
            <DialogDescription>
              Select a new expiration date for this user. Leave it blank to
              remove the expiration.
            </DialogDescription>
          </DialogHeader>
          <div className="py-4">
            <Popover>
              <PopoverTrigger asChild>
                <Button
                  variant={"outline"}
                  className={cn(
                    "w-full justify-start text-left font-normal",
                    !newExpiryDate && "text-muted-foreground"
                  )}
                >
                  <CalendarIcon className="mr-2 h-4 w-4" />
                  {newExpiryDate ? (
                    format(newExpiryDate, "PPP")
                  ) : (
                    <span>Pick a date</span>
                  )}
                </Button>
              </PopoverTrigger>
              <PopoverContent className="w-auto p-0">
                <Calendar
                  mode="single"
                  selected={newExpiryDate}
                  onSelect={setNewExpiryDate}
                  initialFocus
                />
              </PopoverContent>
            </Popover>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setNewExpiryDate(undefined)}>Clear Date</Button>
            <Button
              onClick={() => {
                if (selectedUser) {
                  updateUserMutation.mutate({
                    userId: selectedUser.id,
                    expires_at: newExpiryDate ? format(newExpiryDate, 'yyyy-MM-dd') : null,
                  });
                }
              }}
              disabled={updateUserMutation.isPending}
            >
              {updateUserMutation.isPending ? "Saving..." : "Save"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
      <Dialog
        open={isBulkExpiryDialogOpen}
        onOpenChange={setIsBulkExpiryDialogOpen}
      >
        <DialogContent>
          <DialogHeader>
            <DialogTitle>
              Set Expiry Date for {selectedUserIds.length} user(s)
            </DialogTitle>
            <DialogDescription>
              Select a new expiration date for the selected users. Leave it
              blank to remove the expiration.
            </DialogDescription>
          </DialogHeader>
          <div className="py-4">
            <Popover>
              <PopoverTrigger asChild>
                <Button
                  variant={"outline"}
                  className={cn(
                    "w-full justify-start text-left font-normal",
                    !bulkNewExpiryDate && "text-muted-foreground"
                  )}
                >
                  <CalendarIcon className="mr-2 h-4 w-4" />
                  {bulkNewExpiryDate ? (
                    format(bulkNewExpiryDate, "PPP")
                  ) : (
                    <span>Pick a date</span>
                  )}
                </Button>
              </PopoverTrigger>
              <PopoverContent className="w-auto p-0">
                <Calendar
                  mode="single"
                  selected={bulkNewExpiryDate}
                  onSelect={setBulkNewExpiryDate}
                  initialFocus
                />
              </PopoverContent>
            </Popover>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setBulkNewExpiryDate(undefined)}>Clear Date</Button>
            <Button
              onClick={() => {
                bulkUpdateExpiryMutation.mutate({ userIds: selectedUserIds, expires_at: bulkNewExpiryDate ? format(bulkNewExpiryDate, 'yyyy-MM-dd') : null });
              }}
              disabled={bulkUpdateExpiryMutation.isPending}
            > {bulkUpdateExpiryMutation.isPending ? "Saving..." : "Save for All"} </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
      </div>
    </>
  );
};

export default UserListPage;
