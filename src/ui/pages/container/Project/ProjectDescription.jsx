
import DatasetStyle from "../../../styles/Dataset";
import { useHistory, useParams } from 'react-router';
import {
    Grid,
    Link,
    Typography,
    Card,
    Box,
    CardMedia,
    CardContent,
    ThemeProvider
} from '@mui/material';
import ImageArray from '../../../../utils/getModelIcons';
import React, { useId } from "react";
import CardValue from "../../component/common/CardValue";
import tableTheme from "../../../theme/tableTheme";
import themeDefault from "../../../theme/theme";

const ProjectDescription = (props) => {
    const { name, value, index } = props;

    // const history = useHistory();

    const classes = DatasetStyle();
    const titleId = useId();
    return (
        <ThemeProvider theme={themeDefault}>

<Card  style={{ minHeight: '100px', height: '100%', backgroundColor: ImageArray[index].color ,display: 'flex'}}>
            <Grid container >
                <Grid item xs={3} sm={3} md={3} lg={3} xl={3} style={{ display: 'flex', marginTop: "21px", justifyContent: 'center', }}>
                    <div className={classes.descCardIcon} style={{  color: ImageArray[index].iconColor, backgroundColor: ImageArray[index].color }}>
                        {ImageArray[index].imageUrl}
                    </div>
                </Grid>
                <Grid item xs={9} sm={9} md={9} lg={9} xl={9} style={{ display: 'flex', marginTop: "5px" }} >
                    <CardContent style={{ minWidth: 0, flex: 1 }}>
                        <Typography id={titleId} component="div" variant="subtitle2" style={{ marginBottom: '0px' ,paddingLeft:"0px" }} >
                            {name}
                        </Typography  >
                        <CardValue labelledBy={titleId}>{value}</CardValue>
                    </CardContent>
                    {/* </Box> */}
                </Grid>
            </Grid>
        </Card>
        </ThemeProvider>
    )
}
export default ProjectDescription;