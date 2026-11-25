"""Reset operacional de BD BIM-IoT"""
import sys, os
sys.path.insert(0, os.path.dirname(__file__))
from database import SessionLocal
import db_models

def reset(keep_sensors=False, keep_users=True):
    db = SessionLocal()
    try:
        c1 = db.query(db_models.AssetHistory).delete()
        print(f"  OK AssetHistory: {c1} eliminados")
        c2 = db.query(db_models.BimAsset).delete()
        print(f"  OK BimAsset: {c2} eliminados")
        c3 = db.query(db_models.ModelSensorLink).delete()
        print(f"  OK ModelSensorLink: {c3} eliminados")
        c4 = db.query(db_models.Model).delete()
        print(f"  OK Model: {c4} eliminados")
        if not keep_sensors:
            c5 = db.query(db_models.Sensor).delete()
            print(f"  OK Sensor: {c5} eliminados")
        else:
            print("  -- Sensores conservados")
        if not keep_users:
            cu = db.query(db_models.User).delete()
            print(f"  OK User: {cu} eliminados")
        else:
            print("  -- Usuarios conservados")
        db.commit()
        print("\nRESET COMPLETADO.")
    except Exception as e:
        db.rollback()
        print(f"\nERROR: {e}")
        raise
    finally:
        db.close()

if __name__ == "__main__":
    keep_sensors = "--keep-sensors" in sys.argv
    all_flag = "--all" in sys.argv
    print("=" * 40)
    print("RESET BD BIM-IoT")
    print("=" * 40)
    reset(keep_sensors=keep_sensors and not all_flag, keep_users=not all_flag)
