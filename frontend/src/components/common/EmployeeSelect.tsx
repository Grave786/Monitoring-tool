import React, { useMemo } from 'react';
import { Users } from 'lucide-react';
import { Dropdown, DropdownOption } from './Dropdown';
import { useEmployees } from './useEmployees';

export interface EmployeeSelectProps {
  value: string;
  onChange: (userId: string) => void;
  includeAll?: boolean;
  roleFilter?: string;
  size?: 'sm' | 'md';
  className?: string;
}

export const EmployeeSelect: React.FC<EmployeeSelectProps> = ({
  value,
  onChange,
  includeAll = true,
  roleFilter,
  size = 'md',
  className = '',
}) => {
  const { employees, isLoading, isError } = useEmployees();

  const allValue = value === 'all' ? 'all' : '';

  const options = useMemo<DropdownOption[]>(() => {
    const filtered = roleFilter
      ? employees.filter((u) => u.role === roleFilter)
      : employees;

    const sorted = [...filtered].sort((a, b) =>
      (a.name || '').localeCompare(b.name || '', undefined, { sensitivity: 'base' })
    );

    const mapped: DropdownOption[] = sorted.map((u) => {
      const uid = u._id || u.id || '';
      const initials = (u.name || 'U')
        .split(' ')
        .filter(Boolean)
        .slice(0, 2)
        .map((p) => p[0]?.toUpperCase() || '')
        .join('');

      return {
        value: uid,
        label: u.name || u.email,
        description: u.email,
        icon: (
          <span className="w-6 h-6 rounded-full bg-slate-800 border border-slate-700 flex items-center justify-center text-[10px] font-bold text-sky-400">
            {initials || 'U'}
          </span>
        ),
      };
    });

    if (includeAll) {
      return [
        {
          value: allValue,
          label: `All employees (${sorted.length})`,
          icon: (
            <span className="w-6 h-6 rounded-full bg-sky-500/10 border border-sky-500/30 flex items-center justify-center text-sky-400">
              <Users className="w-3.5 h-3.5" />
            </span>
          ),
        },
        ...mapped,
      ];
    }

    return mapped;
  }, [employees, roleFilter, includeAll, allValue]);

  const normalizedValue = includeAll && (value === 'all' || value === '') ? allValue : value;

  return (
    <Dropdown
      options={options}
      value={normalizedValue}
      onChange={onChange}
      label="Employee:"
      placeholder="All employees"
      leftIcon={<Users className="w-4 h-4 text-sky-400" />}
      searchable
      searchPlaceholder="Search by name or email..."
      size={size}
      loading={isLoading}
      clearable={includeAll}
      clearValue={allValue}
      className={className}
      minMenuWidth={280}
      errorText={isError ? 'Failed to load employees' : undefined}
      ariaLabel="Filter by employee"
    />
  );
};
