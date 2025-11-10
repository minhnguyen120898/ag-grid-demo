import { CommonModule } from '@angular/common';
import { Component, signal, OnInit, inject } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { BaseTable } from '../../shared/ui/base-table/base-table';
import { GridOptions, AllCommunityModule, ModuleRegistry, ColDef, ColGroupDef, CellValueChangedEvent, GridApi, GridReadyEvent } from 'ag-grid-community';
import * as XLSX from 'xlsx';
import { RowGroupingModule } from "ag-grid-enterprise";
import { TimeKeepingRecord, TimeKeepingPivotRecord, getColumnDefs, timeToMinutes } from './time-keeping.model';
import { MatDatepickerModule } from '@angular/material/datepicker';
import { MatNativeDateModule, MAT_DATE_FORMATS, DateAdapter } from '@angular/material/core';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatInputModule } from '@angular/material/input';

ModuleRegistry.registerModules([ AllCommunityModule, RowGroupingModule ]);

export const MY_DATE_FORMATS = {
  parse: {
    dateInput: 'MM/YYYY',
  },
  display: {
    dateInput: 'MMM YYYY',
    monthYearLabel: 'MMM YYYY',
    dateA11yLabel: 'LL',
    monthYearA11yLabel: 'MMMM YYYY',
  },
};

@Component({
  selector: 'app-time-keeping',
  imports: [CommonModule, BaseTable, MatDatepickerModule, MatNativeDateModule, MatFormFieldModule, MatInputModule],
  providers: [
    { provide: MAT_DATE_FORMATS, useValue: MY_DATE_FORMATS }
  ],
  templateUrl: './time-keeping.html',
})
export class TimeKeeping implements OnInit {
  private http = inject(HttpClient);

  public readonly rowData = signal<TimeKeepingPivotRecord[]>([]);
  public readonly columnDefs = signal<(ColDef | ColGroupDef)[]>(getColumnDefs());
  public readonly gridOptions = signal<GridOptions>({
    defaultColDef: {
      resizable: true,
      sortable: true,
    },
    onCellValueChanged: (event: CellValueChangedEvent) => this.onCellValueChanged(event),
  });
  public readonly selectedMonth = signal<Date>(new Date());

  private dates: string[] = [];
  private allRecords: TimeKeepingRecord[] = [];
  private gridApi?: GridApi;

  ngOnInit() {
    this.loadAttendanceData();
  }

  onGridReady(event: GridReadyEvent) {
    this.gridApi = event.api;
  }

  onQuickFilterChange(event: Event) {
    const target = event.target as HTMLInputElement;
    this.gridApi?.setGridOption('quickFilterText', target.value);
  }

  onMonthChange(date: Date) {
    this.selectedMonth.set(date);
    this.filterDataByMonth();
  }

  private dateToString(date: Date): string {
    const year = date.getFullYear();
    const month = String(date.getMonth() + 1).padStart(2, '0');
    const day = String(date.getDate()).padStart(2, '0');
    return `${year}-${month}-${day}`;
  }

  private filterDataByMonth() {
    if (this.allRecords.length === 0) return;

    const selectedDate = this.selectedMonth();
    const year = selectedDate.getFullYear();
    const month = selectedDate.getMonth();
    
    // Create date strings for the selected month (format: YYYY-MM)
    const yearMonth = `${year}-${String(month + 1).padStart(2, '0')}`;

    // Filter records that start with the year-month string
    const filteredRecords = this.allRecords.filter((record) => {
      return record.date.startsWith(yearMonth);
    });

    // Recalculate cumulative hours for the filtered records
    const recordsWithRecalculatedCumulative = this.recalculateCumulativeForFilteredRecords(filteredRecords);

    // Get unique dates and transform data
    this.dates = [...new Set(recordsWithRecalculatedCumulative.map((r) => r.date))].sort();
    const transformedData = this.transformToWideFormat(recordsWithRecalculatedCumulative, this.dates);

    // Update column definitions with date groups
    this.columnDefs.set(this.generateColumnDefs(this.dates));
    this.rowData.set(transformedData);
  }

  private recalculateCumulativeForFilteredRecords(records: TimeKeepingRecord[]): TimeKeepingRecord[] {
    // Group by employee and sort by date
    const sortedRecords = [...records].sort((a, b) => {
      if (a.name !== b.name) {
        return a.name.localeCompare(b.name);
      }
      return a.date.localeCompare(b.date);
    });

    const employeeCumulativeMinutes = new Map<string, number>();

    return sortedRecords.map((record) => {
      // Calculate difference from 8h standard workday in minutes
      const totalHours = record.totalHours || 0;
      const dailyDifferenceMinutes = Math.round((totalHours - 8) * 60);
      const currentCumulative = employeeCumulativeMinutes.get(record.name) || 0;
      const newCumulativeMinutes = currentCumulative + dailyDifferenceMinutes;
      employeeCumulativeMinutes.set(record.name, newCumulativeMinutes);

      return {
        ...record,
        cumulativeHours: newCumulativeMinutes,
      };
    });
  }

  private onCellValueChanged(event: CellValueChangedEvent) {
    const field = event.colDef.field;
    if (!field) return;

    // Check if the changed field is an IN or OUT field
    const dateMatch = field.match(/^(.+)_(in|out)$/);
    if (!dateMatch) return;

    const date = dateMatch[1];
    const rowData = event.data;

    // Get IN and OUT values for this date
    const inTime = rowData[`${date}_in`];
    const outTime = rowData[`${date}_out`];

    // Recalculate total hours for this date
    if (inTime && outTime) {
      const inMinutes = timeToMinutes(inTime);
      const outMinutes = timeToMinutes(outTime);
      const totalHours = (outMinutes - inMinutes) / 60 - 1.5;
      rowData[`${date}_totalTime`] = this.formatHours(totalHours);
    } else {
      rowData[`${date}_totalTime`] = '';
    }

    // Recalculate cumulative hours for all dates for this row
    this.recalculateCumulativeForRow(rowData);

    // Refresh the cells
    event.api.refreshCells({ rowNodes: [event.node!], force: true });
  }

  private recalculateCumulativeForRow(rowData: TimeKeepingPivotRecord) {
    let cumulativeMinutes = 0;

    this.dates.forEach((date) => {
      const totalTimeStr = rowData[`${date}_totalTime`] as string;
      if (totalTimeStr) {
        const [hours, minutes] = totalTimeStr.split(':').map(Number);
        const totalMinutes = hours * 60 + minutes;
        const dailyDifferenceMinutes = totalMinutes - 8 * 60; // 8 hours = 480 minutes
        cumulativeMinutes += dailyDifferenceMinutes;
      }
      rowData[`${date}_cumulative`] = cumulativeMinutes;
    });
  }

  loadAttendanceData() {
    this.http.get('assets/data/attendance_data.json').subscribe({
      next: (jsonData) => {
        const records = this.parseAttendanceJSON(jsonData);
        this.allRecords = this.calculateHours(records);

        // Apply initial month filter
        this.filterDataByMonth();
      },
      error: (error) => {
        console.error('Error loading attendance data:', error);
      },
    });
  }

  private parseAttendanceJSON(jsonData: any): TimeKeepingRecord[] {
    const { users, attendance_records } = jsonData;

    // Create a lookup map for user names
    const userMap = new Map<string, string>();
    users.forEach((user: any) => {
      userMap.set(user.user_id, user.name);
    });

    // Group attendance records by user and date
    const groupedRecords = new Map<string, Map<string, any[]>>();

    attendance_records.forEach((record: any) => {
      const userName = userMap.get(record.user_id);
      if (!userName) return;

      // Extract date from timestamp (YYYY-MM-DD)
      const date = record.timestamp.split('T')[0];

      if (!groupedRecords.has(userName)) {
        groupedRecords.set(userName, new Map());
      }

      const userRecords = groupedRecords.get(userName)!;
      if (!userRecords.has(date)) {
        userRecords.set(date, []);
      }

      userRecords.get(date)!.push({
        time: record.timestamp.split('T')[1], // HH:MM:SS
        status: record.status,
      });
    });

    // Transform to TimeKeepingRecord format
    const records: TimeKeepingRecord[] = [];

    groupedRecords.forEach((dateMap, userName) => {
      dateMap.forEach((dayRecords, date) => {
        // Sort by time
        dayRecords.sort((a, b) => a.time.localeCompare(b.time));

        // Find first IN (status=1) and last OUT (status=0 or last record)
        const checkIn = dayRecords.find((r) => r.status === 1)?.time.substring(0, 5) || '';
        const checkOut = dayRecords[dayRecords.length - 1]?.time.substring(0, 5) || '';

        records.push({
          employeeId: '', // Not in machine data
          name: userName,
          date: date,
          checkIn: checkIn,
          checkOut: checkOut,
        });
      });
    });

    return records;
  }

  private calculateHours(records: TimeKeepingRecord[]): TimeKeepingRecord[] {
    // Sort by employee and date to ensure cumulative hours calculate correctly
    const sortedRecords = [...records].sort((a, b) => {
      if (a.employeeId !== b.employeeId) {
        return a.employeeId.localeCompare(b.employeeId);
      }
      return a.date.localeCompare(b.date);
    });

    const employeeCumulativeMinutes = new Map<string, number>();

    return sortedRecords.map((record) => {
      let totalHours = 0;

      if (record.checkIn && record.checkOut) {
        const inMinutes = timeToMinutes(record.checkIn);
        const outMinutes = timeToMinutes(record.checkOut);
        // Subtract 1.5 hours for lunch break
        totalHours = (outMinutes - inMinutes) / 60 - 1.5;
      }

      // Calculate difference from 8h standard workday in minutes
      const dailyDifferenceMinutes = Math.round((totalHours - 8) * 60);
      const currentCumulative = employeeCumulativeMinutes.get(record.employeeId) || 0;
      const newCumulativeMinutes = currentCumulative + dailyDifferenceMinutes;
      employeeCumulativeMinutes.set(record.employeeId, newCumulativeMinutes);

      return {
        ...record,
        totalHours: totalHours,
        cumulativeHours: newCumulativeMinutes,
      };
    });
  }

  private transformToWideFormat(
    records: TimeKeepingRecord[],
    dates: string[]
  ): TimeKeepingPivotRecord[] {
    const employeeMap = new Map<string, TimeKeepingPivotRecord>();

    records.forEach((record) => {
      if (!employeeMap.has(record.name)) {
        employeeMap.set(record.name, { name: record.name });
      }

      const employee = employeeMap.get(record.name)!;
      const dateKey = record.date;

      employee[`${dateKey}_in`] = record.checkIn;
      employee[`${dateKey}_out`] = record.checkOut;
      employee[`${dateKey}_totalTime`] = record.totalHours
        ? this.formatHours(record.totalHours)
        : '';
      employee[`${dateKey}_cumulative`] =
        record.cumulativeHours !== undefined ? record.cumulativeHours : '';
    });

    return Array.from(employeeMap.values());
  }

  private generateColumnDefs(dates: string[]): (ColDef | ColGroupDef)[] {
    const columnDefs: (ColDef | ColGroupDef)[] = [
      {
        field: 'name',
        headerName: 'Name',
        pinned: 'left',
        width: 250,
        cellStyle: { fontWeight: 'bold' },
      },
    ];

    dates.forEach((date) => {
      columnDefs.push({
        headerName: date,
        children: [
          {
            field: `${date}_in`,
            headerName: 'IN',
            width: 80,
            editable: true,
            cellStyle: (params: { value?: string }) => {
              if (!params.value) return undefined;
              if (timeToMinutes(params.value) > timeToMinutes('08:30')) {
                return { backgroundColor: '#ef4444', color: 'white', fontWeight: 'bold' };
              }
              return undefined;
            },
          },
          {
            field: `${date}_out`,
            headerName: 'OUT',
            width: 80,
            editable: true,
            cellStyle: (params: { value?: string }) => {
              if (!params.value) return undefined;
              if (timeToMinutes(params.value) < timeToMinutes('17:30')) {
                return { backgroundColor: '#ef4444', color: 'white', fontWeight: 'bold' };
              }
              return undefined;
            },
          },
          {
            field: `${date}_totalTime`,
            headerName: 'TOTAL TIME',
            width: 100,
            cellStyle: (params: { value?: string }) => {
              if (!params.value) return undefined;
              // Parse the time format "h:mm" to hours
              const [hours, minutes] = params.value.split(':').map(Number);
              const totalHours = hours + minutes / 60;
              // Show orange background only if less than 8 hours
              if (totalHours < 8) {
                return { backgroundColor: '#fb923c', color: 'white', fontWeight: 'bold' };
              }
              return undefined;
            },
          },
          {
            field: `${date}_cumulative`,
            headerName: 'CUMULATIVE (min)',
            width: 140,
            cellStyle: (params: { value?: string | number }) => {
              if (params.value === undefined || params.value === '') return undefined;
              const numValue =
                typeof params.value === 'string' ? parseFloat(params.value) : params.value;
              if (numValue < 0) {
                return { backgroundColor: '#ef4444', color: 'white', fontWeight: 'bold' };
              }
              return undefined;
            },
          },
        ],
      });
    });

    return columnDefs;
  }

  private formatHours(hours: number): string {
    const h = Math.floor(hours);
    const m = Math.round((hours - h) * 60);
    return `${h}:${m.toString().padStart(2, '0')}`;
  }
}