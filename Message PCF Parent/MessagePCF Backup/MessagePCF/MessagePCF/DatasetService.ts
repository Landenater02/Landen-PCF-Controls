/* eslint-disable */
import { IInputs } from "./generated/ManifestTypes";

type DataSet = ComponentFramework.PropertyTypes.DataSet;

/**
 * Service class for handling dataset operations
 * Provides centralized access to dataset manipulation methods
 */
export class DatasetService {
    private context: ComponentFramework.Context<IInputs>;
    private dataset: DataSet;
    private isCanvas: boolean;
    constructor(context: ComponentFramework.Context<IInputs>) {
        this.context = context;
        this.dataset = context.parameters.dataset;
        this.isCanvas = context.parameters.isCanvas?.raw ?? false;
    }

    /**
     * Update the context and dataset references
     */
    public updateContext(context: ComponentFramework.Context<IInputs>): void {
        this.context = context;
        this.dataset = context.parameters.dataset;
    }

    /**
     * Get the current dataset
     */
    public getDataset(): DataSet {
        return this.dataset;
    }

    /**
     * Get the target entity logical name
     */
    public getEntityLogicalName(): string | null {
        return this.dataset?.getTargetEntityType() || null;
    }

    /**
     * Check if dataset is available and valid
     */
    public isDatasetAvailable(): boolean {
        return !!(this.dataset && this.getEntityLogicalName());
    }

    /**
     * Check if WebAPI is available
     */
    public isWebApiAvailable(): boolean {
        return !!this.context.webAPI;
    }

    /**
     * Refresh the dataset
     */
    public refreshDataset(): void {
        if (this.dataset) {
            this.dataset.refresh();
        }
    }

    /**
     * Get the logical name for the target column
     */
    public getTargetColumnName(): string {
        try {
            const targetLogicalName = this.context?.parameters?.Targetlogicalname?.raw;
            return targetLogicalName || "target"; // fallback to default
        } catch (error) {
            return "target"; // fallback if context not available
        }
    }

    /**
     * Get the logical name for the message column
     */
    public getMessageColumnName(): string {
        try {
            const messageLogicalName = this.context?.parameters?.Messagelogicalname?.raw;
            return messageLogicalName || "message"; // fallback to default
        } catch (error) {
            return "message"; // fallback if context not available
        }
    }

    /**
     * Create a new record in the dataset entity
     */
    public async createRecord(record: { [key: string]: any }): Promise<ComponentFramework.LookupValue> {

        try {
            const result = await (this.isCanvas ? this.createRecordCanvas(record) : this.createRecordWebAPI(record));
            console.log("Record created successfully:", result.id);
            // Refresh dataset to show new record
            this.refreshDataset();

            return result;
        } catch (error) {
            console.error("Error creating record:", error);
            throw error;
        }

        
    }

    public async createRecordWebAPI(record: { [key: string]: any }): Promise<ComponentFramework.LookupValue> {
        try {
            const entityLogicalName = this.getEntityLogicalName();
            if (!entityLogicalName) {
                throw new Error("Unable to determine target entity type");
            }
            console.log("landen test!");
            console.log(record.data);
            console.log(record);

            const result = await this.context.webAPI.createRecord(entityLogicalName, record);
            console.log("Record created successfully (Model-driven):", result.id);
            this.refreshDataset();
            return result;
        } catch (error) {
            console.error("Error creating record (Model-driven):", error);
            throw error;
        }
    }

    public async createRecordCanvas(record: { [key: string]: any }): Promise<ComponentFramework.LookupValue> {
        try {
            const targetColumnName = this.getTargetColumnName();
            const messageColumnName = this.getMessageColumnName();

            const ds = this.context.parameters.dataset as any;
            return await ds.newRecord().then((rec: any) => {
                rec.setValue(targetColumnName, record[targetColumnName]);
                rec.setValue(messageColumnName, record[messageColumnName]);
                return rec.save()
                    .then(() => {
                        console.log("Saved successfully");
                        // Assuming rec has id and entityType properties for LookupValue
                        console.log("LANDEN TEST");
                        console.log(rec.getRecordId());
                        return {
                            id: rec.getRecordId(),
                            name: rec.name || "",
                            entityType: rec.entityType || this.getEntityLogicalName()
                        } as ComponentFramework.LookupValue;
                    })
                    .catch((err: any): never => {
                        console.error("Save error:", err);
                        throw err;
                    });
            });
        } catch (error) {
            console.error("Error creating record (Canvas):", error);
            throw error;
        }
    }

    /**
     * Update an existing record in the dataset entity
     */
    public async updateRecord(recordId: string, data: { [key: string]: any }): Promise<void> {
        if (!this.isDatasetAvailable()) {
            throw new Error("Dataset is not available");
        }

        try {
            await (this.isCanvas ? this.updateRecordCanvas(recordId, data) : this.updateRecordWebAPI(recordId, data));
            console.log("Record updated successfully:", recordId);
            // Refresh dataset to reflect the update
            this.refreshDataset();
        } catch (error) {
            console.error("Error updating record:", error);
            throw error;
        }
    }

    public async updateRecordWebAPI(recordId: string, data: { [key: string]: any }): Promise<void> {
        try {
            if (!this.isWebApiAvailable()) {
                throw new Error("WebAPI is not available");
            }

            const entityLogicalName = this.getEntityLogicalName();
            if (!entityLogicalName) {
                throw new Error("Unable to determine target entity type");
            }

            await this.context.webAPI.updateRecord(entityLogicalName, recordId, data);
            console.log("Record updated successfully (Model-driven):", recordId);
            this.refreshDataset();
        } catch (error) {
            console.error("Error updating record (Model-driven):", error);
            throw error;
        }
    }

    public async updateRecordCanvas(recordId: string, data: { [key: string]: any }): Promise<void> {
        try {
            const targetColumnName = this.getTargetColumnName();
            const messageColumnName = this.getMessageColumnName();

            const ds = this.context.parameters.dataset as any;
            const record = ds.records[recordId];
            
            if (!record) {
                throw new Error(`Record with ID ${recordId} not found in dataset`);
            }

            // Update the record values
            if (data[targetColumnName]) {
                record.setValue(targetColumnName, data[targetColumnName]);
            }
            if (data[messageColumnName]) {
                record.setValue(messageColumnName, data[messageColumnName]);
            }

            await record.save()
                .then(() => {
                    console.log("Record updated successfully (Canvas):", recordId);
                    this.refreshDataset();
                })
                .catch((err: any) => {
                    console.error("Update error:", err);
                    throw err;
                });
        } catch (error) {
            console.error("Error updating record (Canvas):", error);
            throw error;
        }
    }

    /**
     * Delete a record from the dataset entity
     */
    public async deleteRecord(recordId: string): Promise<void> {
        if (!this.isDatasetAvailable()) {
            throw new Error("Dataset is not available");
        }
        const entityLogicalName = this.getEntityLogicalName();
        if (!entityLogicalName) {
            throw new Error("Unable to determine target entity type");
        }

        try {
            (this.isCanvas ? this.deleteRecordCanvas(recordId) : this.deleteRecordWebAPI(recordId));
        
            // Refresh dataset to reflect the deletion
            this.refreshDataset();
        } catch (error) {
            console.error("Error deleting record:", error);
            throw error;
        }
    }

    public async deleteRecordWebAPI(recordId: string): Promise<ComponentFramework.LookupValue> {
        try {
            const entityLogicalName = this.getEntityLogicalName();
            if (!entityLogicalName) {
                throw new Error("Unable to determine target entity type");
            }
            const result = await this.context.webAPI.deleteRecord(entityLogicalName, recordId);
            console.log("Record deleted successfully (Model-driven):", result.id);
            this.refreshDataset();
            return result;
        } catch (error) {
            console.error("Error deleting record (Model-driven):", error);
            throw error;
        }
    }

    public async deleteRecordCanvas(recordId: string): Promise<void> {
        try {
            const ds = this.context.parameters.dataset as any;
            await ds.delete([recordId]).then((res: any) => {
                console.log(`Deleted record (canvas-app): ${recordId}`);
                ds.refresh();
            }).catch((err: any) => {
                console.error("Delete failed:", err);
            });
            return;
        } catch (err) {
            console.error("Delete failed:", err);
        }
    }


}
