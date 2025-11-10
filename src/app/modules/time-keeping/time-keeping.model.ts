import { ColDef, ValueFormatterParams } from 'ag-grid-community';

export interface TimeKeepingRecord {
  employeeId: string;
  name: string;
  date: string;
  checkIn: string;
  checkOut: string;
  totalHours?: number;
  cumulativeHours?: number;
}

export interface TimeKeepingPivotRecord {
  name: string;
  [key: string]: string | number;
}

export function timeToMinutes(time: string): number {
  const [hour, min] = time.split(':').map(Number);
  return hour * 60 + min;
}

export function getColumnDefs(): ColDef[] {
  return [
    { 
      field: 'name',
      headerName: 'Name',
    },
    { 
      field: 'employeeId',
      headerName: 'Employee ID',
      width: 120,
    },
    { 
      field: 'date',
      headerName: 'Date',
      width: 120,
    },
    { 
      field: 'checkIn',
      headerName: 'Check In',
      width: 100,
      cellClass: (params) => {
        if (params.value && timeToMinutes(params.value) > timeToMinutes('08:30')) return 'bg-red-200';
        return '';
      },
    },
    { 
      field: 'checkOut',
      headerName: 'Check Out',
      width: 100,
      cellClass: (params) => {
        if (params.value && timeToMinutes(params.value) < timeToMinutes('17:30')) return 'bg-red-200';
        return '';
      },
    },
    { 
      field: 'totalHours',
      headerName: 'Total Hours',
      width: 120,
      valueFormatter: (params: ValueFormatterParams) => {
        if (!params.value) return '-';
        return params.value.toFixed(2) + 'h';
      },
      cellClass: 'bg-orange-100',
    },
    { 
      field: 'cumulativeHours',
      headerName: 'Cumulative Hours',
      width: 150,
      valueFormatter: (params: ValueFormatterParams) => {
        if (!params.value) return '-';
        return params.value.toFixed(2) + 'h';
      },
      cellClass: 'bg-red-100',
    },
  ];
}

