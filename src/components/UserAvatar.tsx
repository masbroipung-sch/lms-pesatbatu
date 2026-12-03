import { StudentGender, UserRole } from "../types/cbt";
import { getRoleAvatarSrc, inferStudentGender } from "../utils/avatar";

interface UserAvatarProps {
  role: UserRole;
  name?: string;
  jenisKelamin?: StudentGender;
  size?: "xs" | "sm" | "md" | "lg";
  className?: string;
}

const SIZE_CLASSES: Record<NonNullable<UserAvatarProps["size"]>, string> = {
  xs: "w-6 h-6",
  sm: "w-8 h-8",
  md: "w-11 h-11",
  lg: "w-14 h-14",
};

export function UserAvatar({
  role,
  name = "",
  jenisKelamin,
  size = "md",
  className = "",
}: UserAvatarProps) {
  const src = getRoleAvatarSrc({ role, name, jenisKelamin });
  const resolvedGender =
    role === UserRole.SISWA ? inferStudentGender(name, jenisKelamin) : null;

  const alt =
    role === UserRole.ADMIN
      ? "Avatar Admin"
      : role === UserRole.GURU
      ? "Avatar Guru"
      : resolvedGender === "P"
      ? `Avatar Siswi ${name}`.trim()
      : `Avatar Siswa ${name}`.trim();

  return (
    <img
      src={src}
      alt={alt}
      referrerPolicy="no-referrer"
      decoding="async"
      className={`${SIZE_CLASSES[size]} rounded-full object-cover shrink-0 select-none ${className}`}
    />
  );
}
