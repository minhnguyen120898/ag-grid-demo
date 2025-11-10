import { Component, ChangeDetectionStrategy, input, output, computed } from '@angular/core';
import { CommonModule } from '@angular/common';
import { AgGridAngular } from 'ag-grid-angular';
import { ColDef, GridOptions, GridReadyEvent } from 'ag-grid-community';

@Component({
  selector: 'app-base-table',
  standalone: true,
  imports: [CommonModule, AgGridAngular],
  templateUrl: './base-table.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class BaseTable<T> {
  public readonly gridOptions = input.required<GridOptions>();
  public readonly gridClass = input<string>('w-full h-full');
  public readonly rowData = input<T[]>([]);
  public readonly columnDefs = input<ColDef[]>([]);

  public readonly totalRows = input<number>(0);
  public readonly showPaginator = input<boolean>(true);
  public readonly pageSize = input<number>(10);
  public readonly pageSizeOptions = input<number[]>([10, 20, 50, 100]);
  public readonly pageIndex = input<number>(0);

  public readonly gridReady = output<GridReadyEvent>();

  public readonly processPageSizeOptions = computed(() => {
    const rowData = this.rowData();
    const pageSize = this.pageSize();
    const pageSizeOptions = this.pageSizeOptions();

    if (!rowData || rowData.length <= 0) {
      return pageSizeOptions;
    }

    let filtered = pageSizeOptions.filter((opt) => opt <= rowData.length);
    if (pageSize > rowData.length && !filtered.includes(pageSize)) {
      filtered = [...filtered, pageSize];
    }

    return filtered.sort((a, b) => a - b);
  });
}
